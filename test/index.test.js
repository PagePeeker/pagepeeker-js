import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PagePeeker, PagePeekerError, VERSION } from '../src/index.js';

const KEY = 'pp_live_abcdefghijklmnopqrstuvwxyz';
const ID = 'a'.repeat(32);
const QUEUED = { id: ID, status: 'queued' };
const DONE = { id: ID, status: 'done', title: 'Example' };
const NO_RESPONSE = { error: { code: 'test_error', message: 'The test queued no response for this request.' } };

// A fake API: records each request and replies with the next queued response.
let server;
let baseUrl;
let requests;
let responses;

before(async () => {
    server = createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
            const json = body ? JSON.parse(body) : null;
            requests.push({ method: req.method, url: req.url, headers: req.headers, body: json });
            const [status, payload, headers = {}] = responses.shift() ?? [500, NO_RESPONSE];
            res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
            res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

beforeEach(() => {
    requests = [];
    responses = [];
});

function client(options = {}) {
    return new PagePeeker({ apiKey: KEY, signingSecret: 'secret', baseUrl, pollInterval: 10, ...options });
}

test('screenshot returns a render that is done at once', async () => {
    responses.push([200, DONE]);
    const shot = await client().screenshot({ url: 'https://example.com', width: 480 });

    assert.equal(shot.title, 'Example');
    const [request] = requests;
    assert.equal(`${request.method} ${request.url}`, 'POST /shot');
    assert.equal(request.headers.authorization, `Bearer ${KEY}`);
    assert.equal(request.headers['user-agent'], `pagepeeker-js/${VERSION}`);
    assert.deepEqual(request.body, { url: 'https://example.com', width: 480, wait: 60 });
});

test('screenshot polls a queued render until it is done', async () => {
    responses.push([202, QUEUED], [202, QUEUED], [200, DONE]);
    const shot = await client().screenshot({ url: 'example.com', inline: true });

    assert.equal(shot.status, 'done');
    assert.deepEqual(
        requests.map((request) => `${request.method} ${request.url}`),
        ['POST /shot', `GET /shot/${ID}?inline=true`, `GET /shot/${ID}?inline=true`],
    );
});

test('screenshot throws a failed render with its reason', async () => {
    const failed = {
        id: ID,
        status: 'failed',
        reason: 'navigation_failed',
        message: 'No response',
        reason_url: 'https://r',
    };
    responses.push([200, failed]);

    await assert.rejects(client().screenshot({ url: 'example.com' }), (error) => {
        assert.ok(error instanceof PagePeekerError);
        assert.equal(error.code, 'navigation_failed');
        assert.equal(error.reasonUrl, 'https://r');
        assert.equal(error.id, ID);
        return true;
    });
});

test('screenshot times out with the render id', async () => {
    responses.push(...Array(20).fill([202, QUEUED]));

    await assert.rejects(client({ timeout: 25 }).screenshot({ url: 'example.com' }), { code: 'timeout', id: ID });
    assert.equal(requests[0].body.wait, 0);
});

test('API errors carry their code, status and fields', async () => {
    responses.push([400, { error: { code: 'invalid_option', message: 'Bad width', fields: { width: '16 to 3840' } } }]);

    await assert.rejects(client().createShot({ url: 'example.com', width: 1 }), {
        code: 'invalid_option',
        status: 400,
        fields: { width: '16 to 3840' },
    });
});

test('a 429 is retried after Retry-After', async () => {
    responses.push([429, { error: { code: 'rate_limited', message: 'Slow down' } }, { 'Retry-After': '1' }]);
    responses.push([200, { renders_used: 3 }]);

    assert.equal((await client().usage()).renders_used, 3);
    assert.equal(requests.length, 2);
});

test('a 429 is thrown when Retry-After is past the timeout', async () => {
    responses.push([429, { error: { code: 'rate_limited', message: 'Slow down' } }, { 'Retry-After': '30' }]);

    await assert.rejects(client({ timeout: 1000 }).usage(), { code: 'rate_limited', status: 429, retryAfter: 30 });
});

test('a response that is not JSON is invalid_response', async () => {
    responses.push([502, '<html>Bad gateway</html>']);

    await assert.rejects(client().usage(), { code: 'invalid_response', status: 502 });
});

test('a missing key is thrown without a request', async () => {
    await assert.rejects(new PagePeeker({ apiKey: '', baseUrl }).usage(), { code: 'missing_key' });
    assert.equal(requests.length, 0);
});

test('reasons and ips need no key', async () => {
    responses.push([200, { reasons: [{ code: 'x' }] }], [200, { ips: ['1.2.3.4'] }]);
    const pagepeeker = new PagePeeker({ apiKey: '', baseUrl });

    assert.deepEqual(await pagepeeker.reasons(), [{ code: 'x' }]);
    assert.deepEqual(await pagepeeker.ips(), ['1.2.3.4']);
    assert.equal(requests[0].headers.authorization, undefined);
});

test('getShot returns a failed render as it is', async () => {
    responses.push([200, { id: ID, status: 'failed', reason: 'x' }]);

    assert.equal((await client().getShot(ID)).status, 'failed');
    assert.equal(requests[0].url, `/shot/${ID}`);
});

test('download decodes image_base64 or fetches the url', async () => {
    const pagepeeker = client();
    const inline = await pagepeeker.download({ id: ID, image_base64: btoa('abc') });
    assert.deepEqual(inline, new TextEncoder().encode('abc'));

    responses.push([200, 'xyz']);
    const downloaded = await pagepeeker.download({ id: ID, url: `${baseUrl}/files/x.jpeg` });
    assert.deepEqual(downloaded, new TextEncoder().encode('xyz'));
});

test('signedUrl signs the query with HMAC-SHA256', async () => {
    const page = 'https://www.example.com/a b';
    const url = await client().signedUrl({ url: page, width: 480, height: 360, full_page: false });

    const query = `url=${encodeURIComponent(page)}&width=480&height=360&full_page=false&key_id=${KEY.slice(0, 8)}`;
    const signature = createHmac('sha256', 'secret').update(query).digest('hex');
    assert.equal(url, `${baseUrl}/shot?${query}&signature=${signature}`);
});

test('signedUrl encodes a selector', async () => {
    const url = await client().signedUrl({ url: 'example.com', selector: '#a > .b', device: 'iphone-17' });

    assert.ok(url.startsWith(`${baseUrl}/shot?url=example.com&selector=%23a%20%3E%20.b&device=iphone-17&key_id=`), url);
});

test('screenshot returns a PDF, without width and height', async () => {
    const pdf = { ...DONE, url: `${baseUrl}/files/x.pdf`, content_type: 'application/pdf', width: null, height: null };
    responses.push([200, pdf], [200, '%PDF-1.4']);
    const shot = await client().screenshot({ url: 'example.com', format: 'pdf', pdf_paper: 'a3', pdf_landscape: true });

    assert.equal(shot.width, null);
    assert.deepEqual(requests[0].body, {
        url: 'example.com',
        format: 'pdf',
        pdf_paper: 'a3',
        pdf_landscape: true,
        wait: 60,
    });
    assert.deepEqual(await client().download(shot), new TextEncoder().encode('%PDF-1.4'));
});

test('signedUrl refuses wait, fresh and inline, and needs a signing secret', async () => {
    await assert.rejects(client().signedUrl({ url: 'example.com', fresh: true }), { code: 'unknown_option' });
    await assert.rejects(client({ signingSecret: '' }).signedUrl({ url: 'example.com' }), {
        code: 'missing_signing_secret',
    });
});

test('VERSION matches package.json', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
    assert.equal(VERSION, version);
});
