# Modules

Each folder in `app/` is a module. [Architecture](architecture.md) has the rules between modules.

## Feature modules

| Module          | What it does                                 | Start with                    |
| --------------- | -------------------------------------------- | ----------------------------- |
| `accounts`      | accounts, profiles, roles, WebFinger         | `profile.ts`, `roles.ts`      |
| `auth`          | apps, logging in with OpenID Connect, tokens | `authorize.ts`, `tokens.ts`   |
| `notes`         | statuses, who sees them, threads, timelines  | `notes.ts`, `visibility.ts`   |
| `graph`         | follows, blocks, mutes, account notes        | `follows.ts`, `hidden.ts`     |
| `tags`          | hashtags, and those users feature and follow | `tag_queries.ts`              |
| `lists`         | users' lists of accounts                     | `lists.ts`                    |
| `filters`       | users' filters of keywords and statuses      | `filters.ts`, `matching.ts`   |
| `conversations` | users' direct conversations                  | `conversations.ts`            |
| `interactions`  | likes, boosts and reactions                  | `likes.ts`, `shares.ts`       |
| `polls`         | polls on statuses, and votes in them         | `polls.ts`                    |
| `schedules`     | statuses scheduled to be posted later        | `schedules.ts`                |
| `emojis`        | custom emojis, local and remote              | `emojis.ts`                   |
| `media`         | uploads, processing, attachments, cleanup    | `uploads.ts`, `processing.ts` |
| `notifications` | notifications, single and grouped            | `notifications.ts`            |
| `push`          | Web Push subscriptions and pushes            | `pushes.ts`                   |
| `streaming`     | the `/api/v1/streaming` WebSocket            | `session.ts`, `dispatcher.ts` |
| `search`        | searching accounts, statuses and hashtags    | `search.ts`                   |
| `markers`       | where a user read up to in a timeline        | `routes.ts`                   |
| `instances`     | this instance, its keys, remote instances    | `keys.ts`, `reachability.ts`  |
| `moderation`    | blocking instances, and moderating accounts  | `domain_blocks.ts`            |
| `reports`       | reports of accounts to moderators            | `reports.ts`                  |
| `announcements` | announcements from admins to every user      | `announcements.ts`            |
| `trends`        | trending hashtags and statuses               | `refresh.ts`, `scoring.ts`    |
| `suggestions`   | accounts suggested to follow                 | `suggestions.ts`              |
| `previews`      | preview cards of the pages statuses link to  | `cards.ts`, `fetching.ts`     |
| `web`           | the pages Verso renders, such as profiles    | `views.ts`                    |
| `admin`         | `verso admin …` commands                     | `cli.ts`                      |

Boosts are statuses that point at the status they boost, so they live in `notes`, not in a table of
their own.

## Shared modules

| Module       | What it does                                                                  |
| ------------ | ----------------------------------------------------------------------------- |
| `kernel`     | ports, errors, events, pubsub, ids, clock, HTML                               |
| `adapters`   | what the ports run on: S3 and disk files, vips, ffmpeg, the HTTP transports   |
| `config`     | parsing the config file, and the settings computed from it                    |
| `db`         | opening the database, migrations, column types, paging, batches, row locks    |
| `http`       | the Hono app, routes, input and responses, OpenAPI, rate limits               |
| `jobs`       | the job queue, worker and scheduler                                           |
| `federation` | the Versia inbox, delivery, the resolver and the entity registry              |
| `testing`    | fakes for tests: a context, a network, an identity provider, S3, an evil peer |

## Who owns which table

| Table                                                                                        | Module          |
| -------------------------------------------------------------------------------------------- | --------------- |
| `accounts`, `identities`, `roles`, `account_roles`, `web_preferences`, `account_decorations` | `accounts`      |
| `apps`, `oauth_flows`, `access_tokens`                                                       | `auth`          |
| `notes`, `note_mentions`, `note_tags`, `note_versions`, `note_pins`                          | `notes`         |
| `remote_note_totals`, `reply_backfills`, `bookmarks`, `thread_mutes`                         | `notes`         |
| `idempotency_keys`                                                                           | `notes`         |
| `follows`, `blocks`, `mutes`, `account_domain_blocks`, `account_notes`                       | `graph`         |
| `endorsements`, `move_subscribers`                                                           | `graph`         |
| `likes`, `reactions`                                                                         | `interactions`  |
| `polls`, `poll_options`, `poll_ballots`, `poll_votes`                                        | `polls`         |
| `scheduled_notes`                                                                            | `schedules`     |
| `emojis`, `note_emojis`, `account_emojis`                                                    | `emojis`        |
| `media`, `note_media`, `scheduled_note_media`                                                | `media`         |
| `notifications`, `notification_policies`, `notification_requests`                            | `notifications` |
| `notification_permissions`                                                                   | `notifications` |
| `push_subscriptions`, `vapid_keys`                                                           | `push`          |
| `note_search`, `account_search`                                                              | `search`        |
| `markers`                                                                                    | `markers`       |
| `preview_cards`, `note_preview_cards`                                                        | `previews`      |
| `tags`, `featured_tags`, `tag_follows`                                                       | `tags`          |
| `lists`, `list_accounts`                                                                     | `lists`         |
| `filters`, `filter_keywords`, `filter_statuses`                                              | `filters`       |
| `conversations`, `conversation_notes`                                                        | `conversations` |
| `instances`, `instance_keys`                                                                 | `instances`     |
| `domain_blocks`                                                                              | `moderation`    |
| `reports`                                                                                    | `reports`       |
| `announcements`, `announcement_dismissals`, `announcement_reactions`                         | `announcements` |
| `trending_tags`, `trending_statuses`                                                         | `trends`        |
| `suggestion_dismissals`                                                                      | `suggestions`   |
| `rate_limits`                                                                                | `http`          |
| `jobs`, `job_pauses`                                                                         | `jobs`          |
| `deleted_entities`, `delivery_bodies`                                                        | `federation`    |

A module writes only to the tables it owns. The `verso/own-tables` lint rule checks this. The one
exception is the account purge in `app/moderation/account_deletion_queries.ts`, which deletes a
deleted account's rows from every module's tables.

## Packages

| Package              | What it is                                                          |
| -------------------- | ------------------------------------------------------------------- |
| `@versia/protocol`   | Versia 0.7 entities as Zod schemas, references, JSON rules, signing |
| `@versia/client-api` | the Mastodon client API's entities as Zod schemas, and a client     |

Both live in [`packages/`](../packages/) and are imported by name through `deno.json`. Verso only
uses the client API's schemas, but its bundle has the client too, about 26 KB. A separate entry
point for the schemas made Deno 2.9.7 crash at random while type-checking in the Nix sandbox.
`app/client.test.ts` tests logging in, uploads, paging and streaming with the client against Verso,
and `app/http/client_coverage.test.ts` checks it has a method for every route.
