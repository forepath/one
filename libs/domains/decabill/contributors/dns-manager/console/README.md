# @decabill/dns-manager-console

The pages of the DNS add-on: the tab of a service, all domains of a customer and the page of one domain. The API is in [`@decabill/dns-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term   | Meaning                                                                                               |
| ------ | ----------------------------------------------------------------------------------------------------- |
| Target | Whose records a table shows: a grant of a service or a domain                                         |
| Value  | Something that is loaded, for example the domains. Each has its own loading state and error           |
| Change | Something that people do, for example claim a subdomain. The facade tells when it succeeded or failed |
| Area   | Changes that wait for each other: while one runs, the buttons of the others in its area are off       |
| View   | A page, tab or table. When it closes, its requests end and its values are forgotten                   |

## Special rules

- The records are loaded again when the target changes, so a target must stay the same object while only other facts of a domain are refreshed.
- A failed change is shown in the open dialog. Without a dialog it becomes a notice.
- The host shows two parts outside of the add-on's own pages: the list of domains on the page of a DNS account (`dnsAccountSectionUi`) and the page of a zone in the administration (`dnsZonePageUi`).
- Accounts and their zones are never offered to admins, they are the customer's.
