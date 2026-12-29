export declare const VERSION: string;

/** The image formats. The other format is `pdf`. */
export type ImageFormat = 'jpeg' | 'png' | 'webp';

/** Screenshot options. See https://pagepeeker.com/docs/v3/options/ */
export interface ShotOptions {
    /** The page to capture, up to 2,048 characters. `https://` is added when there is no scheme. */
    url: string;
    /** Browser window width, 320 to 3,840. Default 1280. */
    viewport_width?: number;
    /** Browser window height, 200 to 4,320. Default 1024. */
    viewport_height?: number;
    /** Pixels per CSS pixel. Default 1. */
    device_scale_factor?: 1 | 2 | 3;
    /** Capture the whole page, not just the window. Default false. */
    full_page?: boolean;
    /** Default `jpeg`. A `pdf` is the whole page on paper: see `pdf_paper`. It takes no size, quality or `selector`. */
    format?: ImageFormat | 'pdf';
    /** 1 to 100, for jpeg and webp. Default 80. */
    quality?: number;
    /** Resize the image to this width, 16 to 3,840. */
    width?: number;
    /** Resize the image to this height, 16 to 16,383. With `full_page`, up to 50,000 for jpeg and png. */
    height?: number;
    /** Seconds to wait after the page has loaded, 0 to 10. Default 0. */
    delay?: number;
    /** When the page counts as loaded. Default `networkidle2`. */
    wait_until?: 'load' | 'domcontentloaded' | 'networkidle0' | 'networkidle2';
    /** A CSS selector to wait for before the capture, up to 255 characters. */
    wait_for_selector?: string;
    /** Capture only the first element this CSS selector matches, up to 255 characters. Not with `full_page`. */
    selector?: string;
    /**
     * Capture the page as a phone or tablet shows it, such as `iphone-17` or `pixel-10`.
     * Every name: https://pagepeeker.com/docs/v3/options/#devices
     */
    device?: string;
    /** The paper of a PDF. Default `a4`. */
    pdf_paper?: 'a4' | 'a3' | 'letter' | 'legal';
    /** Turn a PDF's paper on its side. Default false. */
    pdf_landscape?: boolean;
    /** Dismiss cookie banners. Default true. */
    block_cookie_banners?: boolean;
    /** Block ads and trackers. Default false. */
    block_ads?: boolean;
    /** Ask the page for its dark theme. Default false. */
    dark_mode?: boolean;
    /** The browser's User-Agent, up to 512 printable characters. */
    user_agent?: string;
    /** The browser's languages, such as `en-US,en;q=0.9`. */
    accept_language?: string;
    /** Maximum age of a cached render, in seconds: 3,600 to 2,592,000. Default 86,400. */
    cache_ttl?: number;
    /** Render again, ignoring the cache. Default false. Not allowed in signed links. */
    fresh?: boolean;
    /** Seconds to wait for the render, 0 to 60. Set by `screenshot()`. Not allowed in signed links. */
    wait?: number;
    /** Include the image in the response as base64. Default false. Not allowed in signed links. */
    inline?: boolean;
}

/** Options for a signed link: all except `wait`, `fresh` and `inline`. `cache_ttl` is at least 86,400. */
export type SignedUrlOptions = Omit<ShotOptions, 'wait' | 'fresh' | 'inline'>;

/** A render. See https://pagepeeker.com/docs/v3/endpoints/create-shot/ */
export interface Shot {
    /** 32 hex characters. The same options give the same id. */
    id: string;
    status: 'done' | 'queued' | 'failed';
    /** The URL of the image or PDF. */
    url?: string;
    rendered_at?: string;
    /** The page's URL after redirects. */
    final_url?: string;
    /** The HTTP status of the page. */
    status_code?: number;
    title?: string;
    description?: string;
    icon?: string;
    /** In pixels. Null for a PDF. */
    width?: number | null;
    /** In pixels. Null for a PDF. */
    height?: number | null;
    bytes?: number;
    content_type?: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
    /** When the file is deleted. */
    expires_at?: string;
    /** The image or PDF as base64, with `inline`. Null when it is over 10 MB or unavailable. */
    image_base64?: string | null;
    image_base64_omitted?: 'too_large' | 'unavailable';
    /** Why the render failed. See https://pagepeeker.com/docs/v3/errors/#failures */
    reason?: string;
    message?: string;
    reason_url?: string;
    failed_at?: string;
}

/** A finished image, as returned by `screenshot()`. */
export interface DoneShot extends Shot {
    status: 'done';
    url: string;
    rendered_at: string;
    final_url: string;
    status_code: number;
    title: string;
    description: string;
    icon: string;
    width: number;
    height: number;
    bytes: number;
    content_type: 'image/jpeg' | 'image/png' | 'image/webp';
    expires_at: string;
}

/** A finished PDF, as returned by `screenshot()` with the format `pdf`. */
export interface DonePdf extends Omit<DoneShot, 'width' | 'height' | 'content_type'> {
    width: null;
    height: null;
    content_type: 'application/pdf';
}

export interface Usage {
    period_start: string;
    period_end: string;
    renders_used: number;
    renders_limit: number;
    requests_per_minute: number;
}

export interface Reason {
    code: string;
    title: string;
    explanation: string;
    url: string;
}

export interface PagePeekerOptions {
    /** Default: the PAGEPEEKER_API_KEY environment variable. */
    apiKey?: string;
    /** For signed links. Default: the PAGEPEEKER_SIGNING_SECRET environment variable. */
    signingSecret?: string;
    /** How long `screenshot()` waits for a render, in ms. Default 120,000. */
    timeout?: number;
    /** How often `screenshot()` checks a queued render, in ms. Default 10,000. */
    pollInterval?: number;
    /** Default `https://api.pagepeeker.com/v3`. */
    baseUrl?: string;
    /** A custom fetch implementation. */
    fetch?: typeof fetch;
}

export declare class PagePeekerError extends Error {
    /**
     * An API error code (https://pagepeeker.com/docs/v3/errors/), the reason a render failed, or one of
     * `timeout`, `network_error`, `invalid_response`, `missing_key`, `missing_signing_secret`.
     */
    code: string;
    /** The HTTP status, when the API returned an error. */
    status: number | null;
    /** The invalid options, with what each one accepts. */
    fields: Record<string, string> | null;
    /** An explanation of why the render failed. */
    reasonUrl: string | null;
    /** The render's id, when it failed or timed out. */
    id: string | null;
    /** Seconds to wait before retrying, for `rate_limited`. */
    retryAfter: number | null;
}

export declare class PagePeeker {
    constructor(options?: PagePeekerOptions);
    /** Takes a screenshot and waits until it is done. Throws a PagePeekerError if the render fails. */
    screenshot(options: ShotOptions & { format?: ImageFormat }, settings?: { timeout?: number }): Promise<DoneShot>;
    screenshot(options: ShotOptions & { format: 'pdf' }, settings?: { timeout?: number }): Promise<DonePdf>;
    screenshot(options: ShotOptions, settings?: { timeout?: number }): Promise<DoneShot | DonePdf>;
    /** Requests a screenshot and returns the response without waiting: done, queued or failed. */
    createShot(options: ShotOptions): Promise<Shot>;
    /** Returns a render by its id: done, queued or failed. */
    getShot(id: string, settings?: { inline?: boolean }): Promise<Shot>;
    /** Returns the bytes of the image or PDF. */
    download(shot: Shot): Promise<Uint8Array>;
    /** Returns this period's usage and the plan's limits. */
    usage(): Promise<Usage>;
    /** Returns every reason a render can fail. */
    reasons(): Promise<Reason[]>;
    /** Returns one reason a render can fail. */
    reason(code: string): Promise<Reason>;
    /** Returns the IP addresses PagePeeker's browsers use. */
    ips(): Promise<string[]>;
    /** Returns a signed link to a screenshot, for use in an `<img>` tag. Create it on your server. */
    signedUrl(options: SignedUrlOptions): Promise<string>;
}
