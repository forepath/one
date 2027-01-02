# @forepath/search-index

Keeps a copy of records in a search index, and finds their ids by words.

## Terms

| Term     | Meaning                                                     |
| -------- | ----------------------------------------------------------- |
| Index    | Copy of records in OpenSearch that finds words fast         |
| Kind     | Type of record with an index of its own, such as `invoices` |
| Document | What the index keeps about one record                       |
| Source   | Reads the records of one kind and makes documents of them   |
| Rebuild  | Writes all documents of a tenant again, page by page        |

## Special rules

- The product sets the fields of the index and the tenant with `createSearchIndexArea`.
- The jobs are only there with `reindex`. The agent controller has jobs of its own.
- `search-index-sync` is never enqueued today: changes are written at once, and the next rebuild makes up for failures.
- The event about a completed rebuild comes when all pages are enqueued, not when they are written.
