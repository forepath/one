# @decabill/notifications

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

- A reference wins over the group, the group over the profile, and the profile over the address of the account.
- A change of a route sends a security notice to the old addresses.
- What an event says, and in which words, belongs to the area of the event.
