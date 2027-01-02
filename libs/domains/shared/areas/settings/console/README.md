# @forepath/settings-console

Settings of an application that administrators change in the console

## Terms

| Term     | Meaning                                                                         |
| -------- | ------------------------------------------------------------------------------- |
| Setting  | An environment variable that administrators can change in the console           |
| Level    | For whom a value applies: all tenants, or one of them                           |
| Override | The value of a level. It wins over the environment variable                     |
| Version  | Changes with the override, so that nobody overwrites the value of somebody else |

## Special rules

- The application provides `SETTINGS_ENVIRONMENT`, `SETTINGS_LABELS` and the guards.
- A reload in the background never replaces what somebody is typing.
