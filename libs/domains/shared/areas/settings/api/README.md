# @forepath/settings-api

Settings of an application that administrators change in the console

## Terms

| Term     | Meaning                                                                         |
| -------- | ------------------------------------------------------------------------------- |
| Setting  | An environment variable that administrators can change in the console           |
| Level    | For whom a value applies: all tenants, or one of them                           |
| Override | The value of a level. It wins over the environment variable                     |
| Version  | Changes with the override, so that nobody overwrites the value of somebody else |

## Special rules

- Services read values with `defineSettings`, never through this area.
- `SETTINGS_STORE` is only for values that no page shows, such as confirmed packages.
- `SETTING_GUARD` lets an area refuse a change of its settings.
