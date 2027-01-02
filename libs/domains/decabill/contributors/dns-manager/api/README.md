# @decabill/dns-manager-api

What other add-ons use of the DNS add-on: host names of a service, and zones for registered domains. The add-on itself is [`@decabill/dns-manager`](../backend/README.md).

## Terms

| Term         | Meaning                                                                                |
| ------------ | -------------------------------------------------------------------------------------- |
| Owned record | A DNS record that another add-on created. The DNS add-on shows it and never changes it |
| Owner        | The add-on behind such a record, and what the record is for there, for example an app  |

## Special rules

- Inject the interface: `@Inject(DNS_MANAGER_API) private readonly dns: DnsManagerApi`.
- Access is checked for the person that the calling add-on works for. Customers need a domain they may change.
