# @decabill/profiles-api

Customers, suppliers and employees: their data, their references, and how far they can be trusted.

## Terms

| Term               | Meaning                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------- |
| Profile            | Data about a customer, a supplier or an employee                                              |
| Reference          | A number of the customer, such as an order or a contract, that invoices and offers show       |
| Custom data        | Entries with a name and a text that administrators and the API add to a profile               |
| Notification route | Recipient and copies for a group of emails, instead of the address of the profile             |
| Trust score        | Number from 0 to 200 that says how reliable a profile is, with the factors that led to it     |
| Trust level        | `green` from 120, `yellow` from 70, otherwise `red`                                           |
| Contribution       | What another business area knows about a profile: counts, factors, reasons against a deletion |

## Special rules

- On the server, inject `CUSTOMERS` as `CustomersApi<EntityManager>`. Methods that take a manager read and write in the
  transaction of the caller.
- `findByUserId` only finds profiles of the current tenant. Use `findInAnyTenant` only when the tenant was checked before.
- An area that knows something about profiles registers `PROFILE_CONTRIBUTIONS`, and leaves out what it does not know.
- The area needs the tokens in `profile-sources.tokens.ts`, which the application offers.
