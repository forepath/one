# @decabill/alert-manager

Alerts for customer servers: a service add-on that watches server values, usage and conditions of other add-ons, and sends messages to channels. The pages are in [`@decabill/alert-manager-console`](../console/README.md).

## Terms

| Term     | Meaning                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Rule     | One alert of a service: a dataset with a threshold, or a condition that another add-on reports           |
| Origin   | Where a rule comes from: predefined by a provider or add-on, from a preset, or own                       |
| Dataset  | A value that can be watched: a signal, a single chart or a usage meter                                   |
| Signal   | A server value such as CPU, from the first source that has it                                            |
| Notice   | A condition that another add-on reports itself, for example "Restart required"                           |
| Incident | One time that a rule was active, from start to end. The history lists them                               |
| Channel  | Where messages go: login email, email, webhook, Slack, Discord or Microsoft Teams                        |
| Delivery | One message of an incident to one channel, with its attempts and result                                  |
| Preset   | Rules for several services that stay linked to it. Switches by hand make a service wait for confirmation |

## Special rules

- Rules, datasets and charts of other add-ons are read from what they declare. No other add-on is imported, and none needs Alerts.
- Only a return to normal sends a message at the end. Other ends are in the history only.
- Provider values are read within a shared limit of requests. Services that waited longest come first, and customers take turns.
- Addresses of webhooks and signing secrets are stored encrypted and are never given out again. Addresses inside private networks are refused, also when a message is sent.
- Emails go to the address of the channel, never to the notification routing of the customer.
- A paused service is not checked, and a preset changes nothing on it.
