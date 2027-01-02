# @decabill/update-manager-console

The service tab of the Updates add-on: package managers, pending updates, automatic updates and update tasks. The API is in [`@decabill/update-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term      | Meaning                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| Selection | What is open next to the list: a package manager, one that is only listed, a task |
| Scope     | Which updates an upgrade installs: all, security updates or selected packages     |

## Special rules

- While a task runs, it is loaded again every 4 seconds. Its output scrolls along until somebody scrolls up.
- The mode chosen for the automatic updates stays in `update-manager-tab.store.ts` while something else is open. Only another mode on the server replaces it.
- The parts of the tab do not open dialogs themselves, they ask the tab.
