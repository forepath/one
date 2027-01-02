# shared-backend-util-contributor-packages

Checks and loads contributor packages that an operator has installed.

| Part                      | For                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `loadContributorPackages` | Finds the packages, checks the signature and every file, and loads what may run       |
| `shareHostModules`        | Gives packages the copies of Nest, TypeORM and the host API that the application uses |

| Result of the check                        | The package                                                    |
| ------------------------------------------ | -------------------------------------------------------------- |
| Signed by us                               | Runs, marked as official                                       |
| Signed with a key of the operator          | Runs, without a mark                                           |
| No signature, unknown key or changed files | Waits until an administrator has confirmed exactly these files |
| From before the check (`keepRunning`)      | Runs and shows a warning                                       |

A package with a problem never stops the application. The result says why it was left out.
