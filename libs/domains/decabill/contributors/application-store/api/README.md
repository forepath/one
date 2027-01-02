# @decabill/application-store-api

What other add-ons may use of the Application Store. The add-on itself is in [`@decabill/application-store`](../backend/README.md).

## Terms

| Term    | Meaning                                                                             |
| ------- | ----------------------------------------------------------------------------------- |
| Project | The compose project of an installed application, with its name and its data volumes |

## Special rules

- Ask for `APPLICATION_STORE_API` as optional: it is missing where the add-on is.
- Nothing here checks who asks. The calling add-on authorizes its own users.
