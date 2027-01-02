# @forepath/settings

Settings of an application that administrators change in the console

## Terms

| Term     | Meaning                                                                         |
| -------- | ------------------------------------------------------------------------------- |
| Setting  | An environment variable that administrators can change in the console           |
| Level    | For whom a value applies: all tenants, or one of them                           |
| Override | The value of a level. It wins over the environment variable                     |
| Version  | Changes with the override, so that nobody overwrites the value of somebody else |

## Special rules

- The product brings its table, its order of the settings and the rule who may see which level (`createSettingsArea`).
- A secret is never sent back. A tenant only learns that the installation has a value, not which one.
- Version `0` means that the level has no override.
