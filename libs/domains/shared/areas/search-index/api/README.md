# @forepath/search-index-api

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

- The index only proposes ids. Read the records from the database with the rights of the user.
- `searchIds` returns `null` while the index is off or does not answer. Use `filterBySearchText` then.
- Offer `SEARCH_SOURCES` in the application to have the index rebuilt.
- Documents never contain secrets or free customer data.
