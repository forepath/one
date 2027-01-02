# @forepath/packages-console

Shows the contributor packages from outside and lets an administrator confirm those without a trusted signature

## Terms

| Term         | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| Package      | Software that an operator has installed next to the application      |
| Official     | Signed with our key. It comes only from the checked signature        |
| Confirmation | An administrator allows exactly these files, named by their checksum |

## Special rules

The application provides `PACKAGES_ENVIRONMENT` and the guards.
