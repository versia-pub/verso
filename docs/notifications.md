# Notifications and push

Notifications are rows in the `notifications` table, sent on over Web Push and streaming. The code
is in [`app/notifications/`](../app/notifications/), [`app/push/`](../app/push/) and
[`app/markers/`](../app/markers/).

## Creating them

`notifyOf`, in [`app/notifications/notifications.ts`](../app/notifications/notifications.ts), is an
event subscriber that creates Mastodon's notification types, plus `reaction`. Most are created in
the same transaction as what caused them. `status`, `update` and `quoted_update` can go to many
users, so jobs in the `notify` queue create them, 100 users per job. The users are found in the
transaction, and a job whose status has since been deleted does nothing.

Undoing the action, or deleting the status, deletes the notification. A muted thread's notifications
are never created, while blocks and mutes of accounts are applied when reading. Each notification
emits `notifications.created`, which push and streaming listen for.

Policies are checked in [`app/notifications/policies.ts`](../app/notifications/policies.ts) as each
notification is created. A filtered notification is stored with `filtered` set, and isn't grouped,
pushed, streamed or added to a conversation. Filtered mentions are counted per account in
`notification_requests`.

## Reading them

Notifications from blocked and muted accounts are hidden by `shownQuery` in
[`app/notifications/notification_queries.ts`](../app/notifications/notification_queries.ts), so
unblocking shows them again.

The group key is stored on each notification when it's created. Mastodon pages groups with one
recursive query. Verso instead reads a page in steps, each reading twice as many notifications as
the last, so it also works on SQLite. See
[`app/notifications/group_queries.ts`](../app/notifications/group_queries.ts).

Markers are rows in `markers`, with a version counting how often each was set.

## Web Push

```text
notifications.created
  │
  ▼
queuePushes (in the transaction): a push job per subscription that wants it,
  │                               grouped by the push service's host
  ▼
push job
  │  look up the notification as the user sees it; gone or now hidden? stop
  │  render it as Mastodon's push: title, body, icon, access token
  │  encrypt it for the browser (aes128gcm, or aesgcm), sign it as this instance (VAPID)
  ▼
POST to the push service
  ├─ 2xx ─────────────► done
  ├─ 404 or 410 ──────► the subscription has gone: delete it
  ├─ other 4xx ───────► give up
  └─ anything else ───► retry, a few times at most
```

Jobs in the `push` queue are grouped by the push service's host, so a service that hangs only holds
up its own pushes. A push service has `[push] timeout_seconds` (10 by default) to answer, and one
that takes longer isn't retried. Pushes ask the service to keep them for two days if the device is
offline.

Encryption is in [`app/push/encryption.ts`](../app/push/encryption.ts) (RFC 8291), and signing in
[`app/push/vapid.ts`](../app/push/vapid.ts) (RFC 8292). Each push's `Unsubscribe-URL` removes its
subscription without a token, until the push expires: it is a JWT of the subscription's id, signed
with the VAPID key ([`app/push/unsubscribe.ts`](../app/push/unsubscribe.ts)). `verso migrate`
creates the VAPID key pair once, in `vapid_keys`, and it never changes, since that would break every
subscription.

Titles are in English, since Verso has no translations yet.

### Subscriptions keep their access tokens

Verso only stores hashes of access tokens, so someone who reads the database can't act as its users.
Push subscriptions are the exception: each one keeps its token in full, in
`push_subscriptions.access_token`, because Mastodon's pushes include it.

So anyone who can read that table can act as each subscribed user until the token is revoked.
Revoking the token or deleting the subscription deletes the stored copy. Mastodon has the same
exposure.

Encrypting the column with a key from the config would protect against a leak of the database alone.
It isn't done for now, because it adds a key to manage and rotate. If it's added later, only this
table's queries change.
