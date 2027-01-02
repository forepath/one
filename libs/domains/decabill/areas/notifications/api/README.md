# @decabill/notifications-api

Decides who receives the emails and messages of Decabill: customers, their own recipients and staff.

## Terms

| Term            | Meaning                                                                                 |
| --------------- | --------------------------------------------------------------------------------------- |
| Group           | Subject of customer emails, such as `invoicing`                                         |
| Route           | Recipient and carbon copies that a customer names for a group or for a reference        |
| Room            | Group of open consoles that get the same message, such as all staff of a tenant         |
| Customer events | Messages about services, payments and documents of customers, which staff can switch on |
| Module notice   | Message that an add-on writes itself                                                    |

## Special rules

- On the server, inject `CUSTOMER_EMAILS` and `OUTPUT_LANGUAGES_SOURCE` with the languages of `util-i18n`.
- The tokens in `notification-sources.tokens.ts` are filled by others, so that this area does not know them.
