# Differences from Mastodon

This page lists where Verso's methods behave differently from Mastodon's in ways an app or a user
would notice. For methods Verso doesn't have at all, see
[Mastodon API compatibility](compatibility.md).

## Federation

Verso federates over Versia, not ActivityPub. Search and follows work with accounts on other Versia
instances, but accounts on Mastodon and other ActivityPub servers can't be found or followed.

- `uri` on accounts and statuses is the entity's Versia URL, which `resolve` in search can look up.
- `url` on accounts and statuses is their page on this instance, such as `/@alice/<id>`, even for a
  remote one such as `/@bob@b.example/<id>`. A boost's `url` is its `uri`.
- A remote account's `acct` is `username@domain`.
- NodeInfo says the software is `verso` and the protocol `versia`. `openRegistrations` is always
  `false`.

## Statuses

- Unlisted statuses are sent to other instances as public, since Versia has no unlisted visibility.
  Other instances may show them on their public timelines.
- A remote poll's counts are refreshed in the background, so opening a poll may show the old counts
  once before the new ones.
- An edit that leaves out `media_ids` or `poll` keeps the status's media or poll. Send `poll: null`
  to remove a poll.
- Statuses have no quote policy. Anyone who can see a public or unlisted status may quote it, and
  only the author may quote a private one. `quote_approval_policy` is ignored, and quotes can't be
  revoked (`403`). A quote is never wider than the status it quotes, and a direct quote has to be of
  the sender or of someone it mentions.
- A status that quotes can't be edited to have no text.
- `/api/v1/statuses/:id/context` only includes the replies Verso already has.

## Preview cards

Every card has the type `link`. Verso doesn't make video or rich embeds or use oEmbed, so `html` and
`embed_url` are empty, and `authors` never has an `account`.

## Accounts

- Blocks aren't federated and don't remove follows. A block hides the account from the blocker, and
  a blocked follower stops seeing the blocker's followers-only statuses unless one mentions it.
- Domain blocks block every account on the domain and its subdomains. They aren't federated and
  don't remove follows, so `GET /api/v1/domain_blocks/preview` always says no follows would be lost.
- Featured hashtags, lists and filters aren't federated.
- Following a hashtag also puts its earlier public statuses on the home timeline, and unfollowing it
  takes them off again.
- `attribution_domains` are stored but not used yet.
- A remote account only has `moved` once its new account confirms the move. See
  [Moving accounts](migration.md).
- `blocked_by` is only filled in for users with the `blocks` permission. For everyone else it's
  `false`.
- `GET /api/v1/preferences` only returns the user's posting defaults. The other preferences are
  always Mastodon's defaults.

## Apps

- `POST /api/v1/apps` also takes `token_endpoint_auth_method`. With `none`, the app is a public
  client, such as one running in a browser. It gets no `client_secret`, sends only its `client_id`
  to `/oauth/token` and `/oauth/revoke`, and must use PKCE. It can't use the `client_credentials`
  grant.
- Every instance has a public app with the client id `verso-web`, for Verso's web app. It has every
  scope and redirects only to `/oauth/web-callback`. Users aren't asked to allow it.

## Media

- Images, video and audio are processed after upload. `POST /api/v2/media` returns `202` until
  processing is done, and a file that can't be processed fails with a `422`.
- Other files are stored as they are, with the type `unknown`.
- A `thumbnail` uploaded with an image or other file is ignored. Mastodon refuses it.
- Custom thumbnails aren't sent to other instances, which make their own previews.

## Notifications

- Verso also sends `reaction` notifications. See [Reactions](reactions.md#notifications).
- Verso never sends `admin.sign_up`, `severed_relationships` or `moderation_warning` notifications,
  and only reports by local users send `admin.report`.
- `quote` and `quoted_update` notifications aren't grouped.

## Timelines

Who may see the public, hashtag and trending link timelines is set in `[timelines_access]` in the
config, not by an admin in the web interface. The `feeds` permission is Mastodon's `view_feeds`.

## Search

- Statuses are only searched when the query has a word, a phrase, a hashtag, `from:` or
  `in:library`, or when `account_id` is given.
- `resolve` fetches accounts and statuses by their Versia URL, and accounts by `username@domain`.

## Instance

- `GET /api/v1/directory` only lists local accounts.
- Every block in `GET /api/v1/instance/domain_blocks` has the severity `suspend`, since Verso blocks
  instances entirely.
- An announcement is taken down when its event ends, and the user stream says so with
  `announcement.delete`.

## Trends

- Statuses are approved for trends by account, not one by one.
- Remote accounts always count as discoverable, since Versia has no such setting.
- Trending statuses and links put the language from `lang` or `Accept-Language` first, since Verso
  has no language or locale settings for accounts.
- Admins don't get a mail when something asks for approval.
- Links follow `trendable_by_default` too.

## Suggestions

Verso suggests the accounts in `suggested_accounts`, then those that most of the accounts the user
follows follow. It doesn't suggest popular accounts.

## Admin

- An admin report's `account` is `null` for a report from another instance or a deleted reporter.
  `assigned_account` is always `null`.
- An admin account's `email`, `ip`, `locale` and `invite_request` are always `null`, and `ips` is
  empty. A local one is always `confirmed` and `approved`, and no account is `disabled` or
  `sensitized`.
- An account action's `type` is `silence` or `suspend`. It creates no warning and sends no email.
- Only a local account can be deleted, and a deleted account can't be unsuspended (`403`).
- Admin domain blocks are always `suspend`. Any other severity gets a `422`.
- Blocks from the config file are listed with ids like `config:spam.example`, and changing or
  removing them gets a `403`.

## Custom emoji

`GET /api/v1/custom_emojis` also lists the viewer's own emoji. See
[Custom emoji](emojis.md#listing-them).
