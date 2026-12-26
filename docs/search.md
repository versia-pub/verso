# Search

Search runs in the database Verso already has, with Postgres's full-text search or SQLite's FTS5.
There's no search server to run.

The code is in [`app/search/`](../app/search/).

## Indexing

```text
a status is posted, edited or received        an account is created, changed or received
  │                                             │
  ▼                                             ▼
indexStatuses (subscriber)                    indexAccountsOf (subscriber)
  │  content warning, text, media descriptions  │  username, display name, domain
  ▼                                             ▼
searchWords: letters and digits, lower case, no accents
  │
  ▼
note_search / account_search, in the same transaction
```

Verso splits text into words itself, in [`app/search/words.ts`](../app/search/words.ts), rather than
leaving it to each database. That way Postgres and SQLite find the same things, and words can never
contain a database's query syntax. "Café" is found as "cafe".

Every status is indexed, local and remote, except boosts. Who can find what is decided at search
time, so an author changing `indexable` doesn't need reindexing. Deleting a status or account
deletes its words through a cascade, plus a trigger on SQLite that clears the FTS5 row.
`verso migrate` indexes anything that isn't indexed yet, 500 at a time.

| Database | Words of a status or account                                                 |
| -------- | ---------------------------------------------------------------------------- |
| Postgres | a `document` tsvector in `note_search`, with a GIN index                     |
| SQLite   | the FTS5 table `note_search_text`, whose rowid is the `note_search` row's id |

Accounts are kept the same way, in `account_search`. FTS5 tables can't reference other tables, so on
SQLite the plain table holds the reference and the FTS5 table only the words. Both are in
[`app/search/index_queries.ts`](../app/search/index_queries.ts).

## Matching words

`matching` in `index_queries.ts` finds rows with words starting with each word searched for, so
`verso soc` finds "Verso social". One-letter words only match whole words, since so many words start
with any one letter, except in a search of the accounts someone follows. A phrase in quotes matches
its words in order.

## Statuses

Mastodon's query syntax is parsed in [`app/search/query.ts`](../app/search/query.ts), and the
queries are in [`app/search/note_search_queries.ts`](../app/search/note_search_queries.ts).

A query has to narrow the search through an index, with a word, a phrase, a hashtag, `from:`,
`in:library` or `account_id`. A query without one, such as `is:sensitive` alone, finds nothing
rather than reading every status.

## Accounts, hashtags and URLs

Accounts are ranked in [`app/search/accounts.ts`](../app/search/accounts.ts), hashtags matched by
prefix in `tags` by [`app/search/hashtag_queries.ts`](../app/search/hashtag_queries.ts), and Versia
URLs resolved by [`app/search/urls.ts`](../app/search/urls.ts).

## Limits

`[search]` in config limits a query's length and how many results a search may skip.
