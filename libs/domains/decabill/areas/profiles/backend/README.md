# @decabill/profiles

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

- A trust score is used for an hour. After that, or after an event that can change it, it is calculated again.
- Scores, payment data and the result of a VAT id check are written in the background, not by the person who edits.
- What an hour of an employee costs never leaves the administration: not in events, and not for the employee.
- The currency of a customer can only change while nothing is open. Each area reports what is open.
- Tables and columns keep their names, because other areas read them with SQL.
- Every answer with an entry has a `version`, custom data a `customDataVersion`. Background data is not part of them.
- Live notices about customers and references go to staff and to the customer, about employees only to administrators.
