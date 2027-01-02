# @decabill/application-store-console

The pages of the Application Store in the billing console: the store, the installed applications, the template repositories of staff, and the tabs in a service and in a swarm. The backend is in [`@decabill/application-store`](../backend/README.md).

## Terms

| Term      | Meaning                                                                                |
| --------- | -------------------------------------------------------------------------------------- |
| Place     | Where an application runs: a server of a service, or a swarm                           |
| Target    | A place that can be chosen in the install dialog                                       |
| Choice    | What has been entered in the install dialog so far (`AppInstallChoiceStore`)           |
| Customize | Hands the files of an application to the editor of Containers instead of installing it |
| Kept data | Volumes of an earlier installation that a new one would take over                      |

## Special rules

- Components only use the facades. They keep nothing between pages, because the state of an application changes on the server.
- The pages for customers and staff are the same components, told apart by the route data `appStoreAdmin`.
- Editors and questions about volumes come from Containers (`CONTAINER_MANAGER_CONSOLE`, `SWARM_VOLUMES_DIALOG`), asked through `CONTRIBUTOR_OFFERS`.
- Customized drafts hold secrets and are only handed over in memory.
- Errors of the API are shown with the words in `labels/app-store-errors.labels.ts`, by their code.
