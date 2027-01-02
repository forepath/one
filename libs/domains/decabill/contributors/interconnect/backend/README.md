# @decabill/interconnect

Private networks between servers and devices of customers: WireGuard tunnels, routing, traffic rules and peering. The pages are in [`@decabill/interconnect-console`](../console/README.md), the part for other add-ons in [`@decabill/interconnect-api`](../api/README.md).

## Terms

| Term            | Meaning                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| Member          | A server or an external device in a network                                                 |
| External device | A laptop or router of the customer. Decabill creates its configuration, but cannot reach it |
| Link            | The tunnel between two members, with its transport and its keys                             |
| Underlay        | The way a link takes: public addresses or a private network of the provider                 |
| Policy          | Which traffic is allowed between the members                                                |
| Peering         | Connects the networks of two customers, each over a gateway                                 |
| Desired state   | Everything that a server should have for all its networks, calculated from the database     |
| Reconcile       | Brings a server to its desired state                                                        |
| Use             | What another add-on runs on a network                                                       |

## Special rules

- The firewall and the network of a server are only changed through Network, which is required on the same service.
- Private keys of servers are created on the server and never leave it.
- Preshared keys and BGP passwords are only in memory until the servers have them, never in the database. A key that is lost before is replaced by a new one for both ends.
- Keys, passwords and tokens are never part of events, emails, the history or logs.
- Every server has one reconciliation at a time. Changes are queued and the last state wins.
- Scripts are built from checked values only.
