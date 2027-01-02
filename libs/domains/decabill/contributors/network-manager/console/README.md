# @decabill/network-manager-console

The service tab of the Network add-on, and the pages for firewall and IDS / IPS presets. The API is in [`@decabill/network-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term     | Meaning                                                                          |
| -------- | -------------------------------------------------------------------------------- |
| View     | What is open next to the list of the tab, for example the rules or one interface |
| Switches | Which rules or protections of a preset are on for one service                    |
| Outcome  | How the last change ended. The page shows it once and then dismisses it          |

## Special rules

- The tab, IDS / IPS, the presets of a service, the preset pages and the services of a preset have a state folder each.
- The state is only read again on its own while something goes on: an installation, a pending rollback, a setup or a rollout.
- The views do not ask for a confirmation themselves, they ask the tab.
- A failed change is a message, except while a dialog is open: then the dialog shows it and stays open.
- Presets of all customers are in the administration. The pages are the same, the route tells them who looks.
