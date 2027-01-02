# @decabill/search-api

Finds pages and records of the whole console with one text.

## Terms

| Term             | Meaning                                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| Record           | Anything the quick search opens, such as an invoice                      |
| Kind             | Type of record. Those of add-ons are called `<add-on>.<kind>`            |
| Area of a record | `customer` for own records, `admin` for those of the tenant              |
| Source           | Conditions, columns and scopes with which the records of a kind are read |
| Page             | A page of the navigation, or one below it                                |

## Special rules

- `toSearchDocument` leaves out empty fields and always names the kind and the tenant.
- An area adds its records to the index with `SEARCH_INDEX_SOURCES`, and to the quick search with `QUICK_SEARCH_SOURCES` of `@forepath/decabill/backend/util-contributor-host`.
