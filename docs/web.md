# The web frontend

Verso serves two things to browsers: a web app, and pages it renders itself for addresses such as
`/@alice`, for visitors who aren't logged in, link previews and search engines.

## The web app

The web app is a SvelteKit app in [`packages/web`](../packages/web), built as static files with no
server rendering. It logs in with PKCE as `verso-web`, keeps several accounts in the browser's
`localStorage`, and shows who is signed in. Its tests run in the `web` flake check, or with
`deno task --cwd packages/web test`, which compiles the runes of `.svelte.ts` files for them into
`packages/web/.runes`. Playwright's end-to-end tests in [`packages/web/e2e`](../packages/web/e2e)
drive Chromium against a throwaway Verso, in the `web-e2e` flake check, or with `deno task e2e`.

`deno task dev-web` runs the app under Vite's dev server with hot reload at `http://localhost:5173`,
and starts two throwaway instances behind it, `local.test` and `remote.test`, which federate with
each other. The pages Verso renders itself, such as `/@alice`, aren't served there. A debug menu,
opened with the button at the bottom of every page, fills the instance with posts, notifications and
follow requests from test users. Its Remote group does the same with users on `remote.test`. The
browser can't reach that instance, so it goes through a small control server that the dev server
runs, which Vite proxies at `/_dev/`. Builds don't include the menu. Its seeds are in
[`seeds.ts`](../packages/web/src/lib/dev/seeds.ts).

The app has a nav, a main column and, on wide screens, a side column. On phones it has a top bar and
a tab bar instead. Which nav entries a visitor sees depends on their permissions, as
[`nav.ts`](../packages/web/src/lib/routes/nav.ts) lists. Its fonts, Bricolage Grotesque and Onest,
are bundled, so the browser requests nothing from other sites.

Opening a post's page, or leaving it, moves the post between its row and the page with a view
transition. Opening a profile moves the account's avatar from its row to the profile header, and
going back moves it again.
[`view-transition-dom.ts`](../packages/web/src/lib/app/view-transition-dom.ts) runs both from
`onNavigate`. It does nothing under reduced motion or without the API.

`deno task build-web` builds it into `packages/web/build`, and the Nix package puts that build into
the binary. A web node reads it into memory at startup, in [`app/http/web.ts`](../app/http/web.ts).
If it isn't built, the node logs a warning and serves only the API.

Its files are served under `/_web/`, rate limited in a bucket of their own. Those under
`/_web/immutable/` are cached for a year. The page's Content-Security-Policy allows its own files
and the hash of its inline script.

A GET or HEAD that accepts HTML, for an address no route serves, gets the app's page, unless the
address is under one of `reservedPaths`. Of those, only `/oauth/web-callback` gets the page. A test
fails if a route is outside `reservedPaths`, so a new top-level path must be added there.

The app logs in as the public app `verso-web`, which every instance has, as
[Differences from Mastodon](api/differences.md#apps) explains.

## Pages Verso renders

The pages are in [`app/web/`](../app/web/), written with Hono's JSX. Each is the web app's page with
the view put into it, with OpenGraph tags for link previews, so the app still starts on top.

| Address                                 | Shows                                                  | File          |
| --------------------------------------- | ------------------------------------------------------ | ------------- |
| `/`                                     | the instance's description and rules, and latest posts | `front.tsx`   |
| `/@alice`, `/@bob@b.example`            | an account, with its pinned and latest posts           | `profile.tsx` |
| `/@alice/with_replies`, `/@alice/media` | the same account page, for its other tabs              | `profile.tsx` |
| `/@alice/:id`                           | a status, with its thread                              | `status.tsx`  |
| `/tags/cats`                            | a hashtag, with its latest posts                       | `tag.tsx`     |

[`views.ts`](../app/web/views.ts) lists them, each with the permission anonymous visitors need to
see it. A page is rendered as an anonymous visitor sees it, whatever the request accepts. If
anonymous visitors may not see it, the address gets the web app's page instead, where the visitor
may be logged in. If there's nothing there, it gets the web app's page as a 404.

A remote account Verso doesn't know isn't fetched. A status not by the account in its address, a
boost, and one anonymous visitors may not see get a 404, including a suspended account's. Mastodon
answers 403 or 410 for those.

A hashtag no status has used, nor anyone followed or featured, gets a 404. Posts on the hashtag and
front pages come only from the feeds `[timelines_access]` lets anyone see. Mastodon renders no posts
on these two pages, only their meta tags.

Pages may show pictures from any `https:` address, since remote accounts' are stored by URL.

To add a page, write its view in `app/web/`, add it to `viewsFor`, and test it with `open` from
[`app/web/testing.ts`](../app/web/testing.ts).
