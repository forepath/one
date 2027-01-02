# @decabill/alert-manager-console

The service tab of the Alerts add-on, the pages for channels and presets, and the thresholds in the charts of a service. The API is in [`@decabill/alert-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term     | Meaning                                                                               |
| -------- | ------------------------------------------------------------------------------------- |
| List     | Channels, presets, services, datasets or incidents, each loaded and emptied by itself |
| Mutation | One change that a view asks for                                                       |
| Outcome  | How a mutation ended. Only the view that asked for it reads it, then it is removed    |

## Special rules

- Signing secrets leave the state as soon as the view has read them, and the view forgets them when its dialog closes.
- The tab reads the alerts of its service again on its own while it is open.
- A failed change inside a dialog is shown there and the dialog stays open. Other failures are messages.
- Lines in charts are left out when the thresholds cannot be read.
- Presets and channels of all customers are in the administration. The pages are the same, the route tells them who looks.
