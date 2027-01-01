# Configuring Verso

Verso reads one TOML file: `config.toml` in the directory it runs from, or the file given with
`--config`. On NixOS, `services.verso.settings` is that file, written as Nix.

[`config.example.toml`](../config.example.toml) lists every setting with its default. This page
covers the ones most instances change.

Verso checks the whole file when it starts. A typo, an unknown key or a value out of range stops it,
with a message saying what's wrong and where. Changes take effect when Verso restarts.

## Secrets

Any string can come from an environment variable or a file, which keeps secrets out of the config:

```toml
database = { postgres = "postgresql://verso:${env:DB_PASSWORD}@db.internal/verso" }

[[auth.issuers]]
client_secret = "${file:/run/secrets/oidc}"
# …
```

A file's trailing newline is dropped, and `$${` gives a literal `${`. If a variable or file is
missing, Verso won't start, and the error names the setting but never shows the value.

## Main options

```toml
domain = "social.example"
database = { postgres = "postgresql://verso@localhost/verso" }

[http]
port = 8080
trusted_proxies = ["127.0.0.1", "::1"]
```

`domain` can't change later, because accounts and federation are tied to it.

`database` is a PostgreSQL connection string, or `{ sqlite = "verso.db" }`. SQLite only suits a
single `verso all` process, since several processes on it can't tell each other what changed.

`trusted_proxies` lists your reverse proxies, as addresses or CIDR ranges. Only they are trusted to
give the client's address in `X-Forwarded-For`, which rate limits use.

## The instance

```toml
[instance]
name = "Example Social"
description = "A small place to talk."
icon = "/etc/verso/icon.png"
thumbnail = "/etc/verso/thumbnail.jpg"
contact = { email = "admin@social.example", account = "admin" }
rules = [
    { id = "kind", text = "Be kind" },
    { id = "spam", text = "No spam", hint = "Advertising counts as spam." },
    { id = "hate", text = "No hate", translations = { fr = { text = "Pas de haine" } } },
]

[instance.privacy_policy]
text = "${file:/etc/verso/privacy.txt}"
updated = 2026-10-01
```

`icon` and `thumbnail` are the paths of image files that apps show for the instance. The icon is a
square PNG. The thumbnail is a wide PNG, JPEG, WebP, GIF or AVIF, and without one, Verso generates a
pattern from the domain. Verso doesn't start if it can't use a file. It reads them as it starts, so
restart it after replacing one.

`contact.account` is the username of a local account to show as the instance's contact.

Each rule needs a unique `id`, which reports name it by. Changing it detaches past reports from the
rule. A rule's `translations` give its text, and hint, in other languages by language code. Apps
pick the one that matches their user's language.

Apps can list the instances Verso knows of and weekly counts of activity, unless you set
`show_peers` or `show_activity` to `false`. Blocked instances are hidden from apps unless
`show_blocks` is `"users"` or `"all"`, and so are the reasons for blocking them, with
`show_block_reasons`.

Apps can list trending hashtags and statuses, unless you set `show_trends` to `false`. They only
trend once you approve them, as [moderating](moderating.md) says, unless you set
`trendable_by_default` to `true`.

Apps suggest accounts to follow: the ones you list in `suggested_accounts`, such as
`["alice", "bob@b.example"]`, and the ones followed by those a user follows. Verso must already know
the remote ones.

`extended_description`, `privacy_policy` and `terms_of_service` are plain text, with a blank line
between paragraphs, and the date they last changed, unquoted. Keep them in files and read them with
`${file:…}`.

## Logging in

Users log in through one or more OpenID Connect providers, each an `[[auth.issuers]]` entry:

```toml
[[auth.issuers]]
name = "Example ID"
url = "https://id.social.example"
client_id = "verso"
client_secret = "${file:/run/secrets/oidc}"
registration = "open"
```

`registration` decides who gets an account when they first log in. `"open"` lets in anyone the
provider does, and `"closed"` lets in nobody. It can also require a claim to hold a value, as in
`{ claim = "groups", contains = "social-users" }`. The default is `"closed"`, so set this before
anyone logs in.

Accounts are linked to the provider's `url`, so changing it cuts them off. Logins are matched to
accounts by provider and user id only, never by email address.

A new account's username comes from `username_claim`, `preferred_username` by default. If that
username is taken, Verso adds a number, such as `username2`. Use `scopes` to request more than
`openid` and `profile`, such as `["groups"]` for a groups claim. `name` is shown on the login page
when there's more than one provider.

## Roles from your provider

Roles give accounts extra permissions. Instead of granting them by hand, you can have the provider
grant them from a claim at each login:

```toml
[[auth.issuers]]
# …
scopes = ["groups"]
roles = [{ claim = "groups", contains = "social-admins", role = "Admin" }]
```

The role has to exist already, so create it first with `verso admin roles create`. When a user logs
in without the claim, the role is taken away again. Roles granted by hand aren't affected.

## Permissions

`[permissions]` sets what everyone can do before roles add more: `anonymous` for logged-out
visitors, and `default` for every user. For example, to stop logged-out visitors from browsing the
instance through the API:

```toml
[permissions]
anonymous = []
```

Setting a list replaces the default, so include everything you want to keep. Permissions only apply
to the client API: other instances can still fetch public statuses over Versia.

| Permission             | Lets a user                                                      |
| ---------------------- | ---------------------------------------------------------------- |
| `read:account`         | view accounts and their profiles                                 |
| `read:account_follows` | view who accounts follow, and who follows them                   |
| `read:note`            | view statuses, as their visibility allows                        |
| `read:note_likes`      | view who liked the statuses they can see                         |
| `read:note_boosts`     | view who boosted the statuses they can see                       |
| `read:reaction`        | view who reacted to the statuses they can see                    |
| `read:emoji`           | view global custom emoji and their own                           |
| `search`               | search accounts, statuses and hashtags                           |
| `owner:account`        | change their own profile and settings                            |
| `owner:follow`         | follow and unfollow accounts                                     |
| `owner:block`          | block and unblock accounts                                       |
| `owner:mute`           | mute and unmute accounts and threads                             |
| `owner:like`           | like statuses                                                    |
| `owner:bookmark`       | bookmark statuses                                                |
| `owner:list`           | make and change lists of accounts                                |
| `owner:filter`         | filter statuses by keyword or by id                              |
| `owner:boost`          | boost statuses                                                   |
| `owner:reaction`       | react to statuses                                                |
| `owner:note`           | post and delete their own statuses                               |
| `owner:media`          | upload media                                                     |
| `owner:emoji`          | add their own custom emoji                                       |
| `owner:notification`   | view and dismiss their own notifications                         |
| `owner:report`         | report accounts and statuses to moderators                       |
| `blocks`               | see who blocks each account, which moderators may need           |
| `feeds`                | see the timelines `[timelines_access]` disables                  |
| `emojis`               | add, change and delete any custom emoji, and make them global    |
| `roles`                | create, change and grant lower roles, with permissions they have |
| `reports`              | view, resolve and reopen every report                            |
| `accounts`             | view every account, and moderate those below their highest role  |
| `federation`           | view, block and unblock instances                                |

## Media

Uploads are stored in a directory, or in an S3 bucket:

```toml
[media]
storage = { filesystem = "/var/lib/verso/media" }

# Or:
[media.storage.s3]
endpoint = "https://s3.eu-west-1.amazonaws.com"
region = "eu-west-1"
bucket = "verso-media"
access_key_id = "AKIAIOSFODNN7EXAMPLE"
secret_access_key = "${file:/run/secrets/s3}"
public_url = "https://media.social.example"
```

Set `public_url` if the bucket's files are public, for example behind a CDN. Without it, Verso
serves the files itself. `prefix` lets the bucket hold other data too.

Uploaded images, and the audio on a profile, are limited to 16 MiB (`max_upload_bytes`), and other
files to 99 MiB (`max_file_bytes`). Images and video over 3840×2160 are scaled down, and custom
emoji are limited to 256 KiB. Uploads that aren't attached to a status within 24 hours are deleted.
The `[media]` section in the example config has the settings for each.

Verso fetches and stores the files of remote attachments, avatars, headers and custom emojis, and
serves them. `cache_remote_media = false` turns that off. The files of attachments cached more than
`remote_media_days` ago, 30 by default, are removed each day, as
[`verso admin media prune`](commands.md#verso-admin-media) does, and fetched again if anyone asks
for them.

`preview_card_days`, unset by default and at least 14, prunes preview cards whose page was fetched
longer ago than that each day, as
[`verso admin preview-cards prune`](commands.md#verso-admin-preview-cards) does.

## Federation

`blocked_domains` and `silent_blocks` block instances, as [Moderating](moderating.md) explains.

Deliveries are retried for `delivery_hours`, 48 by default. Verso stops sending to an instance it
hasn't reached for `unreachable_days`, 7 by default, until it hears from it again.
`remote_status_days`, unset by default, prunes statuses from other instances older than that each
day, as [`verso admin statuses prune`](commands.md#verso-admin-statuses) does. It keeps what local
users refer to or follow. It also prunes accounts from other instances that nothing here refers to,
as [`verso admin accounts prune`](commands.md#verso-admin-accounts) does. `[federation.fetch_limit]`
limits how much Verso fetches from any one instance, and `[federation.rate_limit]` limits how much
one instance can send.

## Limits

`[limits]` sets the maximum length of what users write, such as statuses, bios and alt text, and how
many attachments, mentions and profile fields they can have. The example config lists each one with
its default. Links in a status count as 23 characters, however long they are.

## Rate limits

```toml
[http.rate_limit]
limit = 300
window_seconds = 300
store = "memory"
```

Each client can make `limit` requests per window, counted per account, or per IP address when
there's no account. Counts are kept in each process's `"memory"`, or in the `"database"`, so that
several web nodes share them.

## Logging

`[logging] level` is `trace`, `debug`, `info` (the default), `warning`, `error` or `fatal`.
`[logging] format` is `pretty`, `text` or `json`. See [Logs](running.md#logs).
