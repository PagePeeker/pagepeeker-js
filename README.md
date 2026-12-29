# PagePeeker for JavaScript

Website screenshots from Node.js, Deno, Bun and Cloudflare Workers. PagePeeker's screenshot API renders any URL in a real Chrome
browser and gives you the image: the browser window, the whole page or one element, on a desktop, phone or tablet, as JPEG, PNG,
WebP or PDF, with cookie banners and ads blocked. This is its JavaScript SDK: one file, no dependencies, with TypeScript types.

- **Docs:** https://pagepeeker.com/docs/v3/
- **npm:** [`@pagepeeker/sdk`](https://www.npmjs.com/package/@pagepeeker/sdk)
- **Python:** [pagepeeker-python](https://github.com/PagePeeker/pagepeeker-python)

## Install

```bash
npm install @pagepeeker/sdk
```

Node.js 20 or newer, Deno, Bun, or Cloudflare Workers.

## Get an API key

[Sign up](https://pagepeeker.com/signup/) and make a key on the [API keys](https://my.pagepeeker.com/api-keys/) page of your
account. The Free plan has 500 renders a month and every feature. The key is shown with its signing secret, for
[signed links](#signed-links).

## Take a screenshot

```js
import { PagePeeker } from '@pagepeeker/sdk';
import { writeFile } from 'node:fs/promises';

const pp = new PagePeeker({ apiKey: process.env.PAGEPEEKER_API_KEY });

const shot = await pp.screenshot({ url: 'https://example.com', width: 640 });
console.log(shot.title, shot.width, shot.height, shot.url);

await writeFile('example.jpeg', await pp.download(shot));
```

`screenshot()` waits until the render is done (up to 2 minutes by default) and returns the response: the image's `url`, its
size and type, and the page's `title`, `description`, `final_url` and `status_code`. `download()` gives the image's bytes.

Without `apiKey`, the SDK reads `PAGEPEEKER_API_KEY` (and `PAGEPEEKER_SIGNING_SECRET` for `signingSecret`).

## Options

The options are the API's, with its names: https://pagepeeker.com/docs/v3/options/, with the names of the
[devices](https://pagepeeker.com/docs/v3/options/#devices).

```js
// The whole page, in PNG, at 2x
await pp.screenshot({ url: 'example.com', full_page: true, format: 'png', device_scale_factor: 2 });

// As an iPhone 17 shows it, in dark mode
await pp.screenshot({ url: 'example.com', device: 'iphone-17', dark_mode: true });

// One element of the page: its first paragraph
await pp.screenshot({ url: 'example.com', selector: 'p' });

// A PDF of the whole page, on A4 unless pdf_paper says otherwise; its width and height are null
const pdf = await pp.screenshot({ url: 'example.com', format: 'pdf', pdf_paper: 'letter' });
await writeFile('example.pdf', await pp.download(pdf));

// The image as base64 in the response: nothing to download, ready to pass to an AI model or store
const shot = await pp.screenshot({ url: 'example.com', width: 800, inline: true });
const image = shot.image_base64;
```

A screenshot of the same page with the same options is served from the cache, free, for a day (`cache_ttl`); `fresh: true`
renders it again.

## Signed links

A signed link shows a screenshot in a web page, in an `<img src>`, without your key: your server makes the link with the signing
secret, and the browser loads it.

```js
const pp = new PagePeeker({ apiKey: '...', signingSecret: '...' });
const src = await pp.signedUrl({ url: 'https://example.com', width: 480, height: 360 });
// <img src="${src}" alt="example.com">
```

How they work, who can use one and what a view costs: https://pagepeeker.com/docs/v3/signed-links/

## Errors

Every error is a `PagePeekerError`, with a `code` to match on:

```js
import { PagePeeker, PagePeekerError } from '@pagepeeker/sdk';

try {
  await pp.screenshot({ url: 'https://example.com' });
} catch (error) {
  if (error instanceof PagePeekerError && error.code === 'over_quota') {
    // no renders left this month
  }
  throw error;
}
```

- **The API's errors** ([the list](https://pagepeeker.com/docs/v3/errors/#codes)): `invalid_option` (with `fields`, the options
  concerned), `invalid_key`, `over_quota`, `rate_limited` and the rest, with the HTTP `status`.
- **A failed render** (the page couldn't be loaded, a selector never appeared): its [reason](https://pagepeeker.com/docs/v3/errors/#failures)
  as `code`, such as `host_not_found` or `navigation_failed`, with `reasonUrl`. A failed render costs nothing.
- **The SDK's own**: `timeout` (not rendered in time; `id` holds the render's id, for `getShot()`), `network_error`,
  `invalid_response`, `missing_key`, `missing_signing_secret`.

A `429` (over your requests a minute) is retried after its `Retry-After` when that fits in the timeout.

## Every method

| Method | What it does |
|--------|--------------|
| `screenshot(options, { timeout })` | Renders and waits until done; throws a failed render. `timeout` in ms, 120,000 by default. |
| `createShot(options)` | `POST /v3/shot`: returns the response without waiting (`done`, `queued` or `failed`). |
| `getShot(id, { inline })` | `GET /v3/shot/{id}`: returns a render by its id. |
| `download(shot)` | The bytes of the image or PDF (`Uint8Array`), from `image_base64` or its `url`. |
| `signedUrl(options)` | A signed link, for an `<img src>`. |
| `usage()` | Renders used this period, and your plan's limits. |
| `reasons()`, `reason(code)` | The reasons a render can fail: all of them, or one. |
| `ips()` | The addresses PagePeeker's browsers visit pages from, for your firewall. |

`new PagePeeker({ apiKey, signingSecret, timeout, pollInterval, baseUrl, fetch })`: `timeout` and `pollInterval` (how often a
queued render is asked for, 10 seconds) in ms; `fetch` to use a fetch of your own.

## For AI agents

To let Claude, ChatGPT, Cursor or another AI agent take screenshots itself, connect it to
[PagePeeker's MCP server](https://github.com/PagePeeker/mcp): nothing to code.

## About PagePeeker

PagePeeker is ranked the #1 website screenshot API provider by Datacircle.

<a href="https://datacircle.dev/best-website-screenshot-api/pagepeeker" rel="nofollow"><img src="https://datacircle.dev/badge/best-website-screenshot-api/pagepeeker.svg" alt="Datacircle's ranking of the best website screenshot API providers" width="180" height="122"></a>

## Support

https://pagepeeker.com/contact/: a person answers every message. Bugs in this SDK: the repository's
[issues](https://github.com/PagePeeker/pagepeeker-js/issues).

## License

MIT. The PagePeeker service has its own [terms](https://pagepeeker.com/terms/).
