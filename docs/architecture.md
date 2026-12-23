# Architecture

Verso is a [Versia](https://versia.pub) server with a Mastodon-compatible client API. It's a modular
monolith: one Deno program, split into feature modules, that runs as a web node, a job worker, or
both. PostgreSQL is the only service it needs, though SQLite works too, for small instances and
tests.

## Processes

The command line picks one of three roles:

| Command       | Serves HTTP | Runs jobs | Use                               |
| ------------- | ----------- | --------- | --------------------------------- |
| `verso serve` | yes         | no        | web nodes, behind a load balancer |
| `verso work`  | no          | yes       | job workers                       |
| `verso all`   | yes         | yes       | a small instance in one process   |

`verso migrate` brings the database up to date and makes the instance's keys. `verso admin …` runs
admin commands. [`app/main.ts`](../app/main.ts) reads the command line, and
[`app/run.ts`](../app/run.ts) starts each role.

```text
   clients                remote instances
         │                       │
         ▼                       ▼
┌─────────────────┐     ┌─────────────────┐
│   verso serve   │     │   verso serve   │  …as many as needed
└────────┬────────┘     └────────┬────────┘
         │  rows and jobs        │
         ▼                       ▼
┌─────────────────────────────────────────┐   ┌─────────────┐
│ PostgreSQL: tables, the jobs queue,     │   │ file store: │
│ LISTEN/NOTIFY between processes         │   │ disk or S3  │
└─────────────────────────────────────────┘   └─────────────┘
         ▲  claim jobs           ▲
         │                       │
┌────────┴────────┐     ┌────────┴────────┐
│    verso work   │     │    verso work   │  send to remote instances,
└─────────────────┘     └─────────────────┘  process media, push
```

Processes share nothing but the database and the file store. They tell each other things like "this
cache is stale" or "this status appeared" through Postgres `NOTIFY`. SQLite has no `NOTIFY`, so each
process only hears its own messages and workers poll for jobs. That's why SQLite suits a single
`verso all` process.

## Repository layout

```text
app/                 the server
  main.ts            command line
  run.ts             builds the context and starts each role
  registry.ts        every Versia entity type Verso supports
  services.ts        event subscribers and the ports modules provide to each other
  routes.ts          every module's routes, in order
  queues.ts          every job queue, with its handler and limits
  tables.ts          every table, as the `Database` type
  events.ts          every event, as the `VersoEvent` union
  kernel/            ports and small shared pieces: errors, clock, ids, events, pubsub, …
  config/            the config file, its parsing, and the settings services read
  adapters/          what the ports run on: S3 and disk files, vips, ffmpeg, the HTTP transports
  db/                Kysely setup, migrations, paging, batches, locking
  http/              Hono app, route definitions, input, responses, OpenAPI, rate limits
  jobs/              the job queue, worker and scheduler
  federation/        Versia inbox, delivery, resolver and entity registry
  accounts/ notes/ graph/ …   feature modules
  testing/           fakes and helpers for tests
packages/
  protocol/          @versia/protocol: Versia entities, references, signing
  client-api/        @versia/client-api: Mastodon API entities as Zod schemas, and a client
lint/plugin.ts       Verso's own lint rules
scripts/             import-cycle and unused-dependency checks, the README banner
nix/                 package, container image, NixOS module, checks, dev shell
docs/                these docs and config.example.toml
```

The [module table](modules.md) lists every feature module, the tables it owns and where to start
reading it.

## Layers

```text
HTTP routes (routes.ts)        federation.ts / versia.ts       job handlers
Mastodon API in and out        Versia entities in and out      run what was queued
           │                              │                          │
           └──────────────┬───────────────┴──────────────────────────┘
                          ▼
               services: the module's rules
               plain functions (ctx, input) → result
                          │
           ┌──────────────┼──────────────────────┐
           ▼              ▼                      ▼
     *_queries.ts     other modules'        kernel ports
     (Kysely)         functions             (ctx.files, ctx.transport, …)
           │
           ▼
       database
```

Routes and federation code only translate. A route reads the request, calls a service and renders
the result. It may call a query function directly when there's no rule to apply, like reading a page
of rows or setting a marker. `federation.ts` and `versia.ts` turn Versia entities into service
calls, and rows into entities. Neither has rules of its own.

Services hold the rules. They're plain functions that take a `Context` first and return plain data.
They never import Hono or call `fetch`, and reach the outside world through ports. They fail by
throwing the errors in [`app/kernel/errors.ts`](../app/kernel/errors.ts), whose text is Mastodon's.
That's on purpose: the error text is part of the API, so routes pass these errors through as they
are.

Only `*_queries.ts` files, `app/db/` and test helpers build queries or import Kysely values, which
the `verso/queries-only` lint rule checks. Other files may import Kysely types. Query functions are
named for what they do, like `findLocalAccount` or `rolesOf`. There's no generic "find where"
helper, so callers can't forget a condition such as who may see a row.

`app/db/`, `app/http/` and `app/jobs/` import no feature module, which the
`verso/no-feature-imports` lint rule checks. The root files (`registry.ts`, `services.ts`,
`routes.ts`, `queues.ts`) wire the modules together, and `AppServices` carries what the HTTP app
needs from them.

A module only writes its own tables, and other modules call its functions. A query may read another
module's table when that saves a query, as long as its comment says so. Search is the main example:
it's a read model over statuses, accounts and the follow graph.

`packages/protocol` imports nothing from `app/` and does no I/O, so it can be tested and published
on its own. There are no import cycles anywhere, which `deno task import-cycles` and CI check.

Modules import only the modules below them in the order in
[`scripts/module_order.ts`](../scripts/module_order.ts), and `deno task import-cycles` checks that
too. The known exceptions are listed there and are meant to be removed over time.

## A module's files

Most modules split their code the same way. Small modules may merge some of these.

| File                              | Holds                                                   |
| --------------------------------- | ------------------------------------------------------- |
| `tables.ts`                       | Kysely types of the module's tables                     |
| `*_queries.ts`                    | every query on those tables                             |
| `<name>.ts`, such as `follows.ts` | the services: the rules                                 |
| `events.ts`                       | the events the module emits                             |
| `routes.ts`, `*_routes.ts`        | client API routes                                       |
| `render.ts`                       | rows as client API entities                             |
| `federation.ts`, `versia.ts`      | rows as Versia entities, and what remote instances send |
| `*.test.ts`                       | tests, next to the code they test                       |

Migrations aren't in modules: they are all in [`app/db/migrations/`](../app/db/migrations/), in
order, and [`app/tables.ts`](../app/tables.ts) lists every table.

## The context and its ports

Every service takes a `Context` as its first argument, defined in
[`app/kernel/context.ts`](../app/kernel/context.ts). It carries everything that touches the outside
world, so tests can swap any of it for a fake:

| Field               | What it is                                | Adapters                     |
| ------------------- | ----------------------------------------- | ---------------------------- |
| `db`                | Kysely, or the current transaction        | Postgres, PGlite, SQLite     |
| `clock`             | the time; nothing calls `Date.now()`      | system clock, test clock     |
| `ids`               | new ids of 18 characters                  |                              |
| `urls`              | every public URL Verso hands out          |                              |
| `transport`         | HTTP requests to other servers            | `fetch`, a test network      |
| `files`             | where uploaded files are kept             | disk, S3                     |
| `images`            | resizing and cleaning images              | the `vips` CLI               |
| `playable`          | cleaning and converting video and audio   | the `ffmpeg` CLI             |
| `identityProviders` | OpenID Connect issuers to log in with     | OIDC, development login      |
| `federation`        | keys, blocked domains and the resolver    |                              |
| `pubsub`            | messages between processes                | Postgres `NOTIFY`, in memory |
| `settings`          | what config tells services, computed once |                              |
| `subscribers`       | who hears each event                      |                              |

`contextFor` in [`app/run.ts`](../app/run.ts) is the only place that picks adapters. No module reads
config or environment variables itself.

Two files wire the modules together, so modules don't need to import each other to plug in.
[`app/registry.ts`](../app/registry.ts) lists the Versia entity types and the collections each
module adds to users and notes. [`app/services.ts`](../app/services.ts) lists the event subscribers,
in order, and the services the HTTP app and federation need from modules.

## Transactions, events and jobs

A change and everything it causes commit together, or not at all:

```text
POST /api/v1/statuses
  │
  ▼
ctx.transaction(tx ⇒ …)  ─────────────────────────────────────────────┐
  │  insert the status (notes/note_queries.ts)                        │
  │  emit(tx, { type: "notes.posted", … })                            │
  │    └─ each subscriber with a handler for it, in turn:             │
  │         noteDeliveries   enqueue a delivery job per instance      │  one database
  │         notifyOf         insert notifications of mentions,        │  transaction
  │                          enqueue jobs to notify followers         │
  │                          emit an event for each notification:     │
  │                            queuePushes  enqueue push jobs         │
  │         streamStatuses   publish "status appeared"                │
  │         indexStatuses    write the status's words for search      │
  ▼                                                                   │
commit ───────────────────────────────────────────────────────────────┘
  │
  ├─ afterCommit: published messages go out to every process
  └─ workers wake and claim the new jobs
```

`ctx.transaction` runs its callback in one database transaction, and a nested call joins the outer
one. Anything slow happens later, in a job. A new side effect is a new subscriber, not an edit to
the service.

`ctx.afterCommit` runs code once the transaction commits, so `publish` only reaches other processes
for changes that stuck. [Events, jobs and messages](events-and-jobs.md) covers each part.

## Ids, references and URLs

Every row's primary key is an 18-character id from `ctx.ids`, the longest id Versia allows. It
starts with the time in milliseconds, so ids sort by time and double as paging cursors. See
`app/kernel/ids.ts` for the layout.

Remote accounts, statuses and so on share tables with local ones. `instance_id` is `null` for local
rows, and remote rows also keep `remote_id`, their id on their own instance.

Versia references are only worked out when sending: a local row's is its `id`, and a remote row's is
`domain:remote_id`. No row stores a URL or a full reference, so renaming the instance's domain
doesn't rewrite any rows. Every public URL, such as an account's or a media file's, comes from
`ctx.urls`.
