# @decabill/profiles-console

Pages and dialogs for customers, suppliers and employees, the own profile, and the references of customers.

## Terms

| Term         | Meaning                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| Own profile  | The billing profile of the customer who is signed in                                                     |
| Registry     | The references that a customer can use again                                                             |
| Stored entry | The entry as it was when a dialog was opened. Its version is sent when saving                            |
| Conflict     | Somebody else has saved the entry in the meantime. The dialog shows both versions                        |
| Record tab   | Tab on a detail page that another area adds, such as invoices. This area only adds data and trust itself |

## Special rules

- Live updates load again without a sign of loading. They never change an open form.
- Custom data has its own version, and each entry is one request. Every request takes the version of the answer before.
- The profile and the currency of a customer are two requests. If only the currency is refused, the next attempt uses the
  version of the profile that was already saved.
- Deleting from a table sends no version, because rows of a table have none.
- Other areas get fields and dialogs through `@forepath/decabill/frontend/util-contributor-host`, and data through the
  offers in `@decabill/profiles-api`. Nobody imports a component of this library.

## State

The three lists are in the store (`state/admin-*-profiles`). Single profiles and references are read when they are shown
and are not stored. Pages and components ask `CustomerDetailsFacade`, `SupplierDetailsFacade`, `EmployeeDetailsFacade`
and `CustomerReferencesFacade` for them, never a service.
