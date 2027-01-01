# The web frontend

Verso serves browsers a web app, and renders some pages itself for link previews, search engines and
visitors who aren't logged in.

## The web app

The app is in [`packages/web`](../packages/web). It uses SvelteKit, and is built as static files
with no server rendering. It logs in as [`verso-web`](api/differences.md#apps), a public OAuth app
that every instance has.

| Command                             | Does                                                    |
| ----------------------------------- | ------------------------------------------------------- |
| `deno task dev-web`                 | Runs the app with hot reload at `http://localhost:5173` |
| `deno task build-web`               | Builds it into `packages/web/build`                     |
| `deno task --cwd packages/web test` | Runs its unit tests                                     |
| `deno task e2e`                     | Builds it and runs its end-to-end tests in Chromium     |

The dev server also starts two throwaway instances that federate with each other, `local.test` and
`remote.test`. The debug menu at the bottom of every page fills them with test posts, notifications
and follow requests. The dev server doesn't serve the pages Verso renders.

To have the seeds use photos in place of generated pictures, set `VERSO_DEV_PHOTOS` to the absolute
path of a folder of `<name>.jpg` files. The names are in `people.ts` and `stage.ts` in
`packages/web/src/lib/dev`. A photo that's missing is generated. `local.test` also takes its icon
from `server-icon.png` and its picture from `server-cover.jpg`, if they're there.

### Posting

The composer closes as soon as a post is sent, and
[`outbox.svelte.ts`](../packages/web/src/lib/app/outbox.svelte.ts) waits for the server. The draft
stays on the device until the server takes the post. Retries reuse the `Idempotency-Key`, which the
server remembers for an hour.

### Serving

A web node reads the build into memory at startup, in [`app/http/web.ts`](../app/http/web.ts). If
there is no build, it logs a warning and serves only the API. The Nix package includes the build.

Files are served under `/_web/`, with their own rate limit. The Content-Security-Policy allows only
the app's own files and the hash of its inline script, so the app can't load scripts or fonts from
other sites.

An address that no route serves gets the app's page if the request accepts HTML, unless it is under
one of `reservedPaths`. A new top-level route must be added there, and a test fails if it isn't.

### Installing it

Browsers can install the app from `/manifest.webmanifest`, which names it after the instance, or its
domain if it has no name. The server builds it in
[`app/http/web_manifest.ts`](../app/http/web_manifest.ts).

The icons are in [`packages/web/static/_web/icons`](../packages/web/static/_web/icons). After
changing an SVG, render its PNGs again. `maskable-512.png` and `apple-touch-180.png` come from
`maskable.svg`, and the others from `icon.svg`:

```sh
rsvg-convert -w 512 maskable.svg -o maskable-512.png
```

A [service worker](../packages/web/src/service-worker) lets the app open without a connection. It
keeps the app's page, scripts, styles and fonts, but no posts or media, and shows the kept page only
when the network can't be reached. Only people who are logged in get it, and the dev server never
registers it.

### Saved launch

The app keeps one record in the browser's IndexedDB: the current account, the instance's details,
the newest 20 posts on Home and the posts they reply to, including followers-only and direct ones.
Media files aren't saved.
[`launch-saver.svelte.ts`](../packages/web/src/lib/app/launch-saver.svelte.ts) writes the record and
[`launch.ts`](../packages/web/src/lib/app/launch.ts) reads it.

The next launch shows the record before asking the server for current data. If the server can't be
reached, the saved posts stay up and a message with a Retry button says so.

The record is deleted when the account logs out, its token is refused or you switch accounts. A
different version of the app deletes it too.

## Pages Verso renders

Verso renders the front page, profiles, posts and hashtags. The views are in
[`app/web/`](../app/web/), written with Hono's JSX. Each is put into the app's page with OpenGraph
tags, and the app then starts on top of it.

Pages always show what an anonymous visitor may see:

- If anonymous visitors don't have the permission for a page, it gets the app's page instead.
- If the account, post or hashtag doesn't exist or isn't visible, that page is a 404.
- Remote accounts Verso doesn't know aren't fetched.
- The front page and hashtags show posts only from the feeds that `[timelines_access]` opens to
  everyone.

To add a page, write its view in `app/web/`, add it to [`views.ts`](../app/web/views.ts) with the
permission it needs, and test it with `open` from [`app/web/testing.ts`](../app/web/testing.ts).
