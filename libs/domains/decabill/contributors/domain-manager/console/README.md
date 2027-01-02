# @decabill/domain-manager-console

The pages of the Domain add-on: the tab of a service, all domains, the page of one domain, the contacts, and the fields for domains in orders and offers. The API is in [`@decabill/domain-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term   | Meaning                                                                                         |
| ------ | ----------------------------------------------------------------------------------------------- |
| Value  | Something that is loaded, for example the contacts. Each has its own loading state and error    |
| Change | Something that people do, for example renew. The facade tells when it succeeded or failed       |
| Update | A change that the server answers with the domain                                                |
| Area   | Changes that wait for each other: while one runs, the buttons of the others in its area are off |
| View   | A page, step or dialog. When it closes, its requests end and its values are forgotten           |
| Proof  | Password and second factor for the transfer code                                                |

## Special rules

- The transfer code only lives in its open dialog and never in the store.
- Dialogs do not stack. In the order wizard the contact dialog opens next to the wizard, which steps aside meanwhile.
- A refused change is shown in the open dialog. Without a dialog it becomes a notice.
- A domain that waits for its registrar is loaded again in the background until it is done.
- The order step (`orderPlanFieldsUi`) and the offer fields (`offerPlanFieldsUi`) are shown by the host for plans of the kind `domain`.
