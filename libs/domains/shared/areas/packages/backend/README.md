# @forepath/packages

Shows the contributor packages from outside and lets an administrator confirm those without a trusted signature

## Terms

| Term         | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| Package      | Software that an operator has installed next to the application      |
| Official     | Signed with our key. It comes only from the checked signature        |
| Confirmation | An administrator allows exactly these files, named by their checksum |

## Special rules

- The product decides who may come in (`PackagesAccess`), and where the routes are.
- Access tokens are refused: whoever steals one could otherwise let foreign code into the application.
- The list is made before the application starts, see `loadInstalledPackages`. A confirmation works from the next start on.
