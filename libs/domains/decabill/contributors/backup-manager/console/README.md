# @decabill/backup-manager-console

The service tab and the pages of the Backups add-on. The API is in [`@decabill/backup-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term  | Meaning                                                                                              |
| ----- | ---------------------------------------------------------------------------------------------------- |
| Value | Something the server answers, kept under its name in the store until the view that needs it closes   |
| View  | A page, tab or dialog. When it closes, its values are forgotten and its requests and waits are ended |

## Special rules

- The recovery kit holds encryption passwords. It goes straight into a file and never into the store.
- Values are read again every five seconds, but only while the server works on something that is shown.
- Stored secrets of a target are never shown. A field that stays empty keeps the stored one.
- The pages of customers and administration are the same, the route tells them who looks.
