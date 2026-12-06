# Differences from Mastodon

This page lists where Verso's methods behave differently from Mastodon's. For methods Verso doesn't
have at all, see [Mastodon API compatibility](compatibility.md).

## Federation

Verso federates over Versia, not ActivityPub. Search and follows work with accounts on other Versia
instances, but accounts on Mastodon and other ActivityPub servers can't be found or followed.

- `uri` on accounts and statuses is the entity's Versia URL, which `resolve` in search can look up.
- `url` on accounts and statuses is their page on this instance, such as `/@alice` and
  `/@alice/<id>`. A remote one's is too, such as `/@bob@b.example/<id>`, where Mastodon links to its
  own instance. A boost's `url` is its `uri`.
- A remote account's `acct` is `username@domain`.
- NodeInfo says the software is `verso` and the protocol `versia`, which the NodeInfo schema has no
  name for; Mastodon says `mastodon` and `activitypub`. `openRegistrations` is always `false`, as in
  the instance API.
- A report sent on to another instance says its category, but not which rules were broken. One
  received keeps `spam` or `legal` if it says so; Mastodon files every one as `other`.
- A user may file 400 reports in any 24 hours, and gets a 429 after that. Mastodon counts them per
  UTC day.

## Statuses

- Unlisted statuses are sent to other instances as public, since Versia has no unlisted visibility.
  Verso keeps them off its own public timelines, but other instances may show them on theirs.
- A remote poll's counts change when its instance sends the status again, and when a signed-in user
  opens the poll more than a minute after Verso last had it. Mastodon fetches the poll before it
  answers; Verso queues the fetch, so that answer has the old counts and the next has the new ones.
- An edit that leaves out `media_ids` or `poll` keeps the status's media or poll. Mastodon removes
  them. Send `poll: null` to remove a poll.
- Anyone who can see a public or unlisted status may quote it, and only the author may quote a
  private one. Statuses have no quote policy: `quote_approval_policy` is accepted and ignored, and
  `quote_approval` always says so. A quote is never wider than the status it quotes, so a public
  quote of an unlisted status is posted as unlisted. A direct quote has to be of the sender or of
  someone it mentions.
- Verso doesn't tell a blocked account that it can't quote, so a user who blocks the quoted author
  can't quote them, but one the author blocks can. Quotes can't be revoked: revoking one answers
  `403`. A quote's state is never `pending`, `rejected`, `revoked` or `deleted`; a status whose
  quoted status is deleted has no quote.
- A status that quotes can't be edited to have no text.
- `/api/v1/statuses/:id/context` only includes the replies Verso already has. It doesn't fetch the
  rest of a remote thread.

## Preview cards

- Every card has the type `link`. Verso doesn't make video or rich embeds, or use oEmbed, so `html`
  and `embed_url` are empty.
- `authors` has the page's author but no `account`: Verso doesn't look up `fediverse:creator`, so
  `missing_attribution`, which signed-in viewers get, is always `false`.
- Pages are read as UTF-8 unless the response or the page names another charset. Mastodon also
  guesses it from the bytes.
- A card's image is downloaded and stored by Verso, scaled to fit 640×360. A page's image that is
  too big, or isn't a JPEG, PNG, GIF or WebP, isn't used.
- A failed fetch isn't tried again for the same status.

## Accounts

- Blocking an account isn't federated, and doesn't remove follows. It hides the account from the
  blocker in timelines, notifications, and lists of likes and boosts. A blocked account stays in the
  blocker's lists. A blocked follower stops seeing the blocker's followers-only statuses, unless one
  mentions it, and its votes in the blocker's polls still count. They aren't sent to an instance
  where every follower is blocked, individually or by domain, but one that has other followers
  decides itself who sees them.
- Blocking a domain with `POST /api/v1/domain_blocks` blocks every account on that domain and its
  subdomains, just like blocking each one would. It isn't federated either, and the user's followers
  there stay, and can still be followed, so `GET /api/v1/domain_blocks/preview` always says no
  follows would be lost. The domain must be a domain name.
- Muting an account that's already muted updates the mute. A mute lasts at most five years.
- Featured hashtags aren't federated, since Versia has none, so remote accounts don't have any.
  Their `url` is the hashtag's, since Verso has no page of an account's statuses with it.
- Following a hashtag puts its earlier public statuses on the home timeline too, not just new ones,
  and unfollowing it takes them all off again. Verso puts the home timeline together when it's read.
- A list's title is at most 256 characters, and a request adds or removes at most 100 of its
  accounts. Lists aren't federated.
- A filter's title and keywords are at most 256 characters each, a request adds or changes at most
  100 of its keywords, and it expires at most 100 years from now. Filters aren't federated.
- A whole-word filter keyword counts the letters of every script as part of words, so `café` doesn't
  match `cafés`. Statuses on the public and hashtag streams say which filters they match by id, as
  well as by keyword.
- A filter's `blur` action is stored and returned as it is. The app blurs the media.
- `attribution_domains` are kept as lowercase domain names, and aren't used yet: Verso doesn't check
  a link's `fediverse:creator`.
- A remote account has `moved` once the account it moved to says it moved from it, as Versia's
  migration extension has it. Its followers, blocks, mutes and notes here then move to that account.
  A follower that blocks the new account's domain keeps following the old one, and the notes added
  say where they came from in English.
- Users with the `blocks` permission, usually moderators, see in `blocked_by` whether the account
  blocks them. For everyone else it's always `false`.
- `GET /oauth/userinfo` also takes a token with `read` or `read:accounts`, as `verify_credentials`
  does. Its `sub` and `profile` are the account's `uri`, and `iss` has no trailing slash, as in the
  OAuth metadata.
- `GET /api/v1/preferences` returns the user's posting defaults, which
  `PATCH /api/v1/accounts/update_credentials` sets. The other preferences are always Mastodon's
  defaults: sensitive media hidden, content warnings collapsed, and GIFs not autoplaying.

## Apps

- `POST /api/v1/apps` also takes `token_endpoint_auth_method`. With `none`, the app is a public
  client, such as one running in a browser. It gets no `client_secret`, sends only its `client_id`
  to `/oauth/token` and `/oauth/revoke`, and must use PKCE. It can't use the `client_credentials`
  grant. In Mastodon, every app gets a secret.
- Every instance has a public app with the client id `verso-web`, for Verso's web app. It has every
  scope and redirects only to `/oauth/web-callback`. Users aren't asked to allow it, as with
  Mastodon's own web app.

## Media

- Images are processed after upload: rotated upright, stripped of metadata, and scaled down to the
  instance's size limit. `POST /api/v2/media` returns `202` until processing is done, and
  `GET /api/v1/media/:id` shows when it's ready.
- Other files, such as videos, are stored as they are, with the type `unknown`. Verso doesn't
  process them yet.
- If an image can't be processed, it's deleted, since it may still contain metadata, and the upload
  fails with a `422`.

## Notifications

- `reaction` notifications tell users someone reacted to their status. See
  [Reactions](reactions.md#notifications).
- Verso never sends `admin.sign_up`, `severed_relationships` or `moderation_warning` notifications.
- `admin.report` notifications go to moderators when a local user files a report. Reports from other
  instances don't notify anyone.
- `quote` notifications tell users someone quoted their status, and `quoted_update` ones that a
  status they quoted was edited. Neither is grouped, and only `quote` is filtered by notification
  policies. Push subscriptions can ask for both in `alerts`.
- Notifications from blocked and muted accounts, and about statuses the user can no longer see, are
  left out of lists and counts.
- Notification policies also apply to `reaction` notifications, as they do to likes.
- `supported_types` adds a `fallback` to notifications of types the app didn't list, except the ones
  every Mastodon app knows. The other types Verso sends are `reaction` and `admin.report`, so only
  those get one.
- Notification requests are accepted or dismissed at most 100 at a time.
- Web Push only sends to `https` endpoints, on ports 80, 443 and those in
  `[federation] extra_web_ports`. `PUT /api/v1/push/subscription` resets anything it isn't given,
  the same way creating a subscription does.

## Timelines

- Who may see the public, hashtag and trending link timelines is set in `[timelines_access]` in the
  config, not by an admin in the web interface. Where it says `authenticated` or `disabled`, a
  request without a user is answered 422, and one from a user without the `feeds` permission is
  answered with an empty list if the feed is `disabled`. The `feeds` permission is Mastodon's
  `view_feeds`.
- Hashtag and trending link timelines share one setting. A link timeline asks for both local and
  remote statuses whatever it is sent.

## Search

- Statuses are only searched when the query has a word, a phrase, a hashtag, `from:` or
  `in:library`, or when `account_id` is given. One-letter words only match whole words.
- `exclude_unreviewed` does nothing, since Verso doesn't review hashtags.
- `resolve` fetches accounts and statuses by their Versia URL, and accounts by `username@domain`.

## Instance

- `GET /api/v1/directory` only lists local accounts, so `local` changes nothing.
- `GET /api/v1/instance/activity` counts a week's logins by the access tokens issued that week, so a
  user who stays logged in isn't counted. Deleted statuses aren't counted.
- Every block in `GET /api/v1/instance/domain_blocks` has the severity `suspend`, since Verso blocks
  instances entirely.
- An announcement is taken down when its event ends, and the user stream says so with
  `announcement.delete`. Mastodon hides it without telling apps.
- An announcement's statuses are the ones its links lead to when it's saved, found by their Versia
  URL. It only mentions accounts Verso already knows of.
- An announcement can be reacted to with any Unicode emoji, and with the shortcode of one of the
  instance's global custom emojis. Mastodon takes the Unicode emojis from a list of its own.

## Trends

- Trends only show what an admin approved, unless `trendable_by_default` is set. Mastodon's default
  is the same. Statuses are approved by account, not one by one.
- Verso scores hashtags, links and statuses every minute, not every five. Statuses from the last two
  days can trend.
- Hashtags are scored by public statuses only. The history shown on a hashtag counts unlisted
  statuses too.
- A local account's statuses only trend if it's discoverable. Remote accounts always count as
  discoverable, since Versia has no such setting. Statuses with no language can trend.
- Trending statuses aren't ordered by the viewer's languages, and admins don't get a mail when
  something asks for approval.
- `show_trends = false` answers `200` with an empty list. The link timeline answers `404` then.
- Links follow `trendable_by_default` too, which Mastodon only uses to skip review mails. A link
  trends if an admin approved it, or else its website, or else the default does. Links with no
  language can trend, and aren't ordered by the viewer's languages.
- A link counts accounts that shared it in public statuses and boosts, and its history counts the
  same. The link timeline lists the public statuses whose first link it is, by discoverable
  accounts, without those of accounts the viewer blocks or mutes. It has no `local`, `remote` or
  `only_media`.

## Suggestions

- Verso suggests the accounts in `suggested_accounts`, then those that most of the accounts the user
  follows follow, with `featured` and `friends_of_friends` as their sources. Mastodon also suggests
  popular accounts and ones like those the user just followed, which Verso doesn't.
- Mastodon shuffles the suggestions and keeps them for 15 minutes. Verso lists them in order, from
  current data.
- A local account has to be discoverable to be suggested. Remote accounts always count as
  discoverable, since Versia has no such setting.

## Admin

- An admin report's `account` is `null` for a report from another instance, and once the reporter's
  account is deleted. `assigned_account` is always `null`. `action_taken_by_account` is `null` for a
  report resolved with `verso admin reports resolve`.
- An admin account's `email`, `ip`, `locale` and `invite_request` are always `null`, and `ips` is
  empty: Verso doesn't keep them. A local one is always `confirmed` and `approved`, never
  `disabled`, and no account is `sensitized`.
- Listing admin accounts by `email`, `ip` or `invited_by`, or with the status `pending`, `disabled`
  or `sensitized`, finds none. Names match literally: `%` and `_` aren't wildcards.
- An account action's `type` is `silence` or `suspend`. It creates no warning, sends no email, and
  ignores `warning_preset_id`, `text` and `send_email_notification`. Unlike on Mastodon, a moderator
  can't act on their own account.
- Only a local account can be deleted. A deleted account can't be unsuspended (`403`).
- Admin domain blocks are always `suspend`, with `reject_media` and `reject_reports` `true`.
  Creating one needs `severity` set to `suspend`, and any other severity gets a `422`.
- Blocks from the config file are listed after the others, with ids like `config:spam.example` and a
  `created_at` of 1970. Changing or removing them gets a `403`.

## Custom emoji

- `GET /api/v1/custom_emojis` also lists the viewer's own emoji. See
  [Custom emoji](emojis.md#listing-them).
