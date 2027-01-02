# shared-shared-util-contributor-contract

Names, relations and public interfaces of areas and contributors, for backend and console. This library is part of the
host API: contributors of other authors may use it under the additional permission in its license.

| Function                                    | For                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| `areaApi<T>(key)`, `contributorApi<T>(key)` | Name of a public interface, used for injection and in `requires` and `optional` |
| `areaToken<T>(key, name)`                   | Name for injection inside one area or contributor                               |
| `consoleOffer<T>(key, name)`                | Name of something a contributor offers in the console                           |
| `defineScopes(prefix, actions)`             | Permissions for access tokens                                                   |
| `orderRegistrations(list)`                  | Start order, with everything that is missing, doubled or runs in a circle       |

The names are plain texts, so a package with its own copy of this library still means the same interface.
