// PagePeeker screenshot API client. Docs: https://pagepeeker.com/docs/v3/

export const VERSION = '1.0.1';

const BASE_URL = 'https://api.pagepeeker.com/v3';
const MAX_WAIT = 60; // seconds
const REQUEST_TIMEOUT = 30_000; // ms, on top of a request's wait
const NOT_IN_SIGNED_LINKS = ['wait', 'fresh', 'inline'];

export class PagePeekerError extends Error {
    constructor(code, message, { status = null, fields = null, reasonUrl = null, id = null, retryAfter = null } = {}) {
        super(message);
        this.name = 'PagePeekerError';
        this.code = code;
        this.status = status;
        this.fields = fields;
        this.reasonUrl = reasonUrl;
        this.id = id;
        this.retryAfter = retryAfter;
    }
}

export class PagePeeker {
    constructor(options = {}) {
        this.apiKey = options.apiKey ?? env('PAGEPEEKER_API_KEY');
        this.signingSecret = options.signingSecret ?? env('PAGEPEEKER_SIGNING_SECRET');
        this.timeout = options.timeout ?? 120_000;
        this.pollInterval = options.pollInterval ?? 10_000;
        this.baseUrl = (options.baseUrl ?? BASE_URL).replace(/\/+$/, '');
        this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    }

    async screenshot(options, { timeout = this.timeout } = {}) {
        const deadline = Date.now() + timeout;
        const wait = secondsUntil(deadline);
        let shot = await this.#request('POST', '/shot', { body: { ...options, wait }, wait, deadline });

        while (shot.status === 'queued') {
            const left = deadline - Date.now();
            if (left <= 0) {
                throw new PagePeekerError('timeout', `Not rendered within ${timeout / 1000} seconds.`, { id: shot.id });
            }
            await sleep(Math.min(this.pollInterval, left));
            shot = await this.#request('GET', shotPath(shot.id, options.inline), { deadline });
        }

        if (shot.status === 'failed') {
            throw new PagePeekerError(shot.reason, shot.message, { reasonUrl: shot.reason_url, id: shot.id });
        }
        return shot;
    }

    createShot(options) {
        return this.#request('POST', '/shot', { body: options, wait: options.wait ?? 0 });
    }

    getShot(id, { inline = false } = {}) {
        return this.#request('GET', shotPath(id, inline));
    }

    async download(shot) {
        if (typeof shot.image_base64 === 'string') {
            return Uint8Array.from(atob(shot.image_base64), (char) => char.charCodeAt(0));
        }
        if (!shot.url) {
            throw new PagePeekerError('invalid_response', `Render ${shot.id} has no image (status: ${shot.status}).`, {
                id: shot.id,
            });
        }

        const response = await this.#fetch(shot.url, { headers: { 'User-Agent': `pagepeeker-js/${VERSION}` } });
        if (!response.ok) {
            const code = response.status === 404 ? 'not_found' : 'invalid_response';
            throw new PagePeekerError(code, `GET ${shot.url}: HTTP ${response.status}.`, {
                status: response.status,
                id: shot.id,
            });
        }
        return new Uint8Array(await response.arrayBuffer());
    }

    usage() {
        return this.#request('GET', '/usage');
    }

    async reasons() {
        const answer = await this.#request('GET', '/reasons', { auth: false });
        return answer.reasons;
    }

    reason(code) {
        return this.#request('GET', `/reasons/${encodeURIComponent(code)}`, { auth: false });
    }

    async ips() {
        const answer = await this.#request('GET', '/ips', { auth: false });
        return answer.ips;
    }

    async signedUrl(options) {
        if (!this.apiKey) {
            throw new PagePeekerError('missing_key', 'No API key: pass apiKey or set PAGEPEEKER_API_KEY.');
        }
        if (!this.signingSecret) {
            throw new PagePeekerError(
                'missing_signing_secret',
                'No signing secret: pass signingSecret or set PAGEPEEKER_SIGNING_SECRET.',
            );
        }
        const refused = NOT_IN_SIGNED_LINKS.filter((name) => options[name] != null);
        if (refused.length > 0) {
            throw new PagePeekerError('unknown_option', `Signed links don't take ${refused.join(', ')}.`, {
                fields: Object.fromEntries(refused.map((name) => [name, 'Not allowed in signed links.'])),
            });
        }

        const query = `${toQuery(options)}&key_id=${encodeURIComponent(this.apiKey.slice(0, 8))}`;
        const signature = await hmacSha256(this.signingSecret, query);
        return `${this.baseUrl}/shot?${query}&signature=${signature}`;
    }

    async #request(method, path, { body = null, auth = true, wait = 0, deadline = Date.now() + this.timeout } = {}) {
        const headers = { 'User-Agent': `pagepeeker-js/${VERSION}`, Accept: 'application/json' };
        if (auth) {
            if (!this.apiKey) {
                throw new PagePeekerError('missing_key', 'No API key: pass apiKey or set PAGEPEEKER_API_KEY.');
            }
            headers.Authorization = `Bearer ${this.apiKey}`;
        }
        if (body !== null) {
            headers['Content-Type'] = 'application/json';
        }
        const url = this.baseUrl + path;
        const init = { method, headers, body: body === null ? undefined : JSON.stringify(body) };

        for (;;) {
            const response = await this.#fetch(url, init, wait * 1000 + REQUEST_TIMEOUT);
            let answer;
            try {
                answer = await response.json();
            } catch {
                throw new PagePeekerError('invalid_response', `${method} ${url}: HTTP ${response.status}, not JSON.`, {
                    status: response.status,
                });
            }
            if (response.ok) {
                return answer;
            }

            const retryAfter = Number(response.headers.get('Retry-After')) || null;
            if (response.status === 429 && retryAfter !== null && Date.now() + retryAfter * 1000 < deadline) {
                await sleep(retryAfter * 1000);
                continue;
            }
            const error = answer?.error ?? {};
            const message = error.message ?? `${method} ${url}: HTTP ${response.status}.`;
            throw new PagePeekerError(error.code ?? 'invalid_response', message, {
                status: response.status,
                fields: error.fields ?? null,
                retryAfter,
            });
        }
    }

    async #fetch(url, init, timeout = REQUEST_TIMEOUT) {
        try {
            return await this.fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
        } catch (error) {
            const method = init.method ?? 'GET';
            if (error?.name === 'TimeoutError') {
                throw new PagePeekerError('timeout', `${method} ${url}: no response within ${timeout / 1000} seconds.`);
            }
            throw new PagePeekerError('network_error', `${method} ${url}: ${error?.message ?? error}`);
        }
    }
}

function shotPath(id, inline) {
    return `/shot/${encodeURIComponent(id)}${inline ? '?inline=true' : ''}`;
}

function toQuery(options) {
    return Object.entries(options)
        .filter(([, value]) => value != null)
        .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
        .join('&');
}

async function hmacSha256(secret, message) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
        'sign',
    ]);
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
    return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function secondsUntil(deadline) {
    return Math.max(0, Math.min(MAX_WAIT, Math.floor((deadline - Date.now()) / 1000)));
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function env(name) {
    try {
        return globalThis.process?.env?.[name] ?? globalThis.Deno?.env?.get(name);
    } catch {
        return undefined;
    }
}
