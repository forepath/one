# shared-backend-util-access

Says who may call each route and live connection, and makes sure that nothing is forgotten.

| Marking                                          | Who gets in                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| `@UsersRoles(...)`                               | Users with one of the roles                                                       |
| `@SignedIn()`                                    | Every signed-in user. The service checks whom the record belongs to               |
| `@RequireInteractiveSession()`                   | People in a browser session, no tokens                                            |
| `@ServiceAccess()`                               | Another of our backends, checked by the sign-in guards                            |
| `@ServiceAccess('signature')`                    | A sender without an account. The route checks it itself, in the way that is named |
| `@Public({ reason, protectedBy })`               | Everyone. Says why, and what protects the route                                   |
| `@LiveConnection({ access, inbound, outbound })` | The same for a live connection, with the permission of each message               |

- `AccessCheckModule` stops the start of the application if a marking is missing.
- `collectAccess(AppModule)` reads the routes of a whole application, including modules in other libraries, without starting it.
- `formatAccessList` writes one line per route. Each backend stores its list in `access-list.txt`, and a test compares it. So every change of access is a changed line in the review.

After a change that is intended, write the list again:

```bash
UPDATE_ACCESS_LIST=true npx nx test decabill-backend-billing-manager --testPathPatterns=access-list --skip-nx-cache
```

The guards themselves are in `libs/domains/identity/backend`.
