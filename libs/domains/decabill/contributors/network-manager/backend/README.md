# @decabill/network-manager

Network of customer servers: a service add-on for firewall, IDS / IPS, interfaces, addresses, routes, forwarding and NAT. The pages are in [`@decabill/network-manager-console`](../console/README.md), the part for other add-ons in [`@decabill/network-manager-api`](../api/README.md).

## Terms

| Term       | Meaning                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------- |
| Overview   | Firewall, interfaces, routes and history of a server, read live                          |
| Entry      | An address, a route, a bond, a VLAN or NAT that Decabill writes to `network.conf`        |
| Change     | One write to a server, with its state in the history                                     |
| Tooling    | The packages and scripts that the add-on itself needs on the server                      |
| Owner      | Another add-on that has declared a row. Customers see it, but cannot remove it           |
| IDS / IPS  | Fail2Ban with a mode: only detect, or block as well                                      |
| Protection | One kind of attack that IDS / IPS looks for, for example SSH logins                      |
| Preset     | Firewall rules or IDS / IPS settings for several services                                |
| Assignment | A preset on a service, with the rules that are switched there                            |
| Rollout    | Brings a changed preset to its services one after another. It stops at the first failure |

## Special rules

- Every change is confirmed: the server restores the state before on its own if Decabill does not reach it afterwards.
- A lock per service in the database and one on the server prevent two changes at the same time.
- Rules that would block SSH or the node agent are refused. Both stay reachable whatever a preset says.
- Scripts are built from checked values only. Changed scripts reach older servers with the next change of bonds or VLANs, so a new version has to understand the old `network.conf`.
- Interfaces, bonds and VLANs that Decabill has not created are never changed.
- IDS / IPS never blocks the addresses of Decabill, the own addresses of the server and the host tunnels of other add-ons.
