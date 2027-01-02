# decabill-backend-util-contributor-host

What a contributor may use from the Decabill application, and where it can add something: interfaces, contribution types and helpers. Part of the host API: extensions may use it under a license of their choice.

| Folder                         | Content                                                                   |
| ------------------------------ | ------------------------------------------------------------------------- |
| `contributions/`               | `defineDecabillContributor` and the types that only Decabill knows        |
| `platform/`                    | Tokens for host data, for example `SERVICES`, and their interfaces        |
| `servers/`, `dns/`, `domains/` | Contracts and helpers of server, DNS and domain providers                 |
| `addons/`, `metrics/`, `jobs/` | Contracts of add-ons: tabs, navigation, charts, meters, alert rules, jobs |
| `scripts/`                     | Shell parts for setups and actions on servers                             |
| `search/`                      | Kinds of records for the quick search                                     |

A contributor never imports the billing manager. If something is missing, it is added here as an interface with a token, and the application provides it.
