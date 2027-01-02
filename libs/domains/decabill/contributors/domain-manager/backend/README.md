# @decabill/domain-manager

Domains of customers: registration, transfer, connection and renewal at registrars, as a service add-on. The pages are in [`@decabill/domain-manager-console`](../console/README.md). The registrars are contributors of their own, DNS zones belong to [`@decabill/dns-manager`](../../dns-manager/backend/README.md). Plans, prices, invoices, accounts of customers and the public list of endings belong to the host.

## Terms

| Term            | Meaning                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Domain          | The subject of one service. Each domain has its own subscription                                           |
| Registrar       | Who registers domains at the registry. Registered with `domainRegistrar` of the host                       |
| Ending          | The part after the name, for example `com`. Its purchase prices are read from each registrar once a day    |
| Contact         | Owner, administration, technology or billing of a domain. The details are stored encrypted                 |
| Operation       | One request to a registrar, recorded before it is sent                                                     |
| Unclear         | An operation whose answer was lost. The domain is looked up at the registrar before anything is sent again |
| Registrar state | Balance, prices and problems of one registrar account                                                      |
| Own account     | A registrar account of the customer. Domains stay in it when the contract ends                             |
| Kept zone       | A DNS zone that is ready while the domain still uses its previous nameservers                              |

## Special rules

- A paid request is never sent twice: an unclear operation is settled by looking the domain up.
- A domain is never deleted. It is only not renewed.
- Domains and contacts of somebody else look as if they did not exist (404).
- The transfer code is only shown to the customer in a signed-in session after a second check, never stored in readable form and never logged.
- Emails, webhooks and logs contain names, dates and codes, never details of contacts.
- A chosen own account is never replaced by the account of the operator.
