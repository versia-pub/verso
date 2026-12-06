# Streaming

There's no separate streaming server: any `verso serve` or `verso all` process takes WebSockets on
`/api/v1/streaming`, on the same port as the API.

The code is in [`app/streaming/`](../app/streaming/), with each kind of stream in its own file:
`user.ts`, `lists.ts`, `public.ts`, `hashtags.ts` and `direct.ts`.

## How a status reaches a client

```text
a status is posted, edited, deleted or boosted
  │
  ▼
streamStatuses (subscriber, in the transaction)
  │  publish on streaming.statuses after commit: the status's id, or for a
  │  deleted one, who could have seen it
  ▼
every process hears it
  │
  ▼
dispatcher: one per process, one message at a time
  │
  ├──► user streams      the author and their followers, each rendered as they see it
  ├──► list streams      the lists the author is in, each rendered as its owner sees it
  ├──► public streams    rendered once, as anyone sees it
  └──► hashtag streams   rendered once, as anyone sees it
         │
         ▼
       each session subscribed to a stream it is on ──► WebSocket
```

Messages carry ids, not statuses, so nothing private travels between processes. Each process looks
the status up itself for its own sessions. Other events arrive the same way:

| Channel                 | Goes to                            |
| ----------------------- | ---------------------------------- |
| `notifications.created` | the user's `user` streams          |
| `notifications.merged`  | the user's `user` streams          |
| `filters.changed`       | the user's `user` streams          |
| `conversations.changed` | the user's `direct` streams        |
| `announcements.changed` | every `user` stream, rendered once |
| `announcements.reacted` | every `user` stream                |

A conversation that loses all its statuses is gone, so nothing is sent for it.

The dispatcher, in [`app/streaming/dispatcher.ts`](../app/streaming/dispatcher.ts), subscribes once
to each channel per process, rather than once per WebSocket, and hands each message to each kind of
stream. It handles messages one at a time, so a client never gets a status's delete before its
update, though publishing doesn't wait for it. If more than 1,000 messages are waiting, new ones are
dropped and a warning is logged.

## Rendering and who gets what

Each viewer's home timeline is checked separately, 8 viewers at a time. Then a home status is
rendered for up to 500 of its viewers at once, with one query for all of them for each part that
differs between them, such as what each liked. Public and hashtag statuses are rendered once for
everyone, in [`app/streaming/shared.ts`](../app/streaming/shared.ts), and aren't sent to viewers who
block or mute the author. Permissions and [`[timelines_access]`](configuration.md) are checked for
each message, so a viewer who loses a permission stops getting statuses.

A home status goes to its author, their followers, and the users who follow one of its hashtags, if
it's on their home timeline. A list's status goes to its owner if its author is in the list and it's
on the list's timeline.

Deletes go to everyone who could have had the status: its author, the accounts it mentions and,
unless it was direct, the author's followers. A public status's delete also goes to every user who
follows a hashtag, because its hashtags are gone with it. On public streams, every public status's
delete is sent. On list streams, the delete of every status but a direct one goes to the lists its
author is in. Clients ignore ids they don't have.

## A WebSocket's life

The route is in [`app/streaming/routes.ts`](../app/streaming/routes.ts), and each WebSocket's
session in [`app/streaming/session.ts`](../app/streaming/session.ts). A `list` subscription starts
once a query has found whose list it is.

The WebSocket closes when its token is revoked, which every process hears on `tokens.revoked`. When
the user's roles change, `roles.changed` makes it look up its permissions again.

## Limits

`[streaming]` in config limits how many WebSockets an account may open, how many streams each may
have, and how long a hashtag stream's tag may be. Sockets are counted per process, since processes
don't share counts, so with three web nodes an account can open three times as many.

## SQLite

On SQLite, messages stay in the process that sent them, so a client only hears about changes made in
the process it's connected to. Use a single `verso all` process with SQLite if you need streaming.

## Tests

Most tests open sessions with a fake socket and wait for the dispatcher with its `idle()`, rather
than opening real WebSockets. [`app/streaming/routes.test.ts`](../app/streaming/routes.test.ts)
opens real ones, against a test server, for the route itself.
