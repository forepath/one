# @decabill/search-console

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

- The application places the component of `loadQuickSearch` into its top bar.
- `QUICK_SEARCH_HOST` names the kinds, other words for pages and the guards that are open.
- Pages behind an unknown guard are not offered.
- `QUICK_SEARCH_KIND_ORDER` decides the order of the groups. Add new kinds there.
