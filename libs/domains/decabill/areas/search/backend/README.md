# @decabill/search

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

- The application offers the sources with `QUICK_SEARCH_RECORDS`. Their conditions decide what somebody may see.
- Ids from the index are read with the same conditions, so old documents never become hits.
- Customer sources have no index, because it does not know the owner of every record.
- `QUICK_SEARCH_ORDER` decides the order of equally good hits. Add new kinds there.
- Pages of add-ons are remembered for 30 seconds per user.
