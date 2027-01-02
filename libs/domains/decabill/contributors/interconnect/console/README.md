# @decabill/interconnect-console

The pages of the networks and the service tab of the Interconnect add-on. The API is in [`@decabill/interconnect`](../backend/README.md), where its terms are explained.

## Terms

| Term    | Meaning                                                                                        |
| ------- | ---------------------------------------------------------------------------------------------- |
| Section | Part of a network that is only read when its tab is opened: policy, routing, peerings, history |
| Lookup  | What a dialog offers for selection, read when it opens and forgotten when it closes            |

## Special rules

- Private keys of devices are created in the browser and stay there. They are not in the store and never sent.
- Pages read again on their own only while members or links are on their way.
- The pages of customers and administration are the same, the route tells them who looks.
- A failed change is a message, except while a dialog waits for it: then the dialog shows it and stays open.
