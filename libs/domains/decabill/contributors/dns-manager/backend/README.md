# @decabill/dns-manager

DNS for customers: a service add-on with own domains, subdomains of offered zones and their records. The pages are in [`@decabill/dns-manager-console`](../console/README.md), what other add-ons use in [`@decabill/dns-manager-api`](../api/README.md). Zones, providers, DNS accounts and the offers of the plans belong to the host.

## Terms

| Term         | Meaning                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Zone         | A domain at a DNS provider. It belongs to the platform or to one customer                                     |
| Own domain   | A zone of a customer. It can be used by several services or by none                                           |
| Grant        | The right of a service to a whole zone or to one subdomain, read-only or writable                             |
| Root         | The name that a grant covers, for example `shop.example.com`. Records outside of it are never shown           |
| Label hold   | A generated subdomain that is reserved for a service for 15 minutes before it is claimed                      |
| Owned record | A record that another add-on created. It is shown here but only that add-on changes it                        |
| Cleanup      | Records of an ended service that could not be deleted at the provider. They are tried again in the background |

## Special rules

- Zones, grants and services of somebody else look as if they did not exist (404).
- A subdomain that is the host name of a server, or that is taken or held by another service, cannot be claimed.
- The NS and SOA records of a zone itself are shown but never changed. Subdomains have no NS records.
- Records are always read from and written to the provider. The database only knows who may change what.
- Taking a domain off a service keeps the domain and its records. Releasing a subdomain deletes its records first, so that the next owner does not inherit them.
- Own domains that were never delegated and that no service uses are removed after a number of days, with a notice before.
- Zones in an own DNS account of the customer are only disconnected, never deleted at the provider.
