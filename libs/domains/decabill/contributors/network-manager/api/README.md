# @decabill/network-manager-api

What other add-ons may use of the Network add-on, and where they can add something. The add-on itself is in [`@decabill/network-manager`](../backend/README.md).

## Terms

| Term            | Meaning                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| Target          | One service of a subscription, with the user who acts                                       |
| Owned rows      | Rules, addresses, routes and NAT that an add-on declares. Users see the owner               |
| Owned change    | Adds or removes owned rows and runs files and commands of the add-on in one change          |
| Readiness       | Whether the tooling of Network is installed on the server                                   |
| Interface owner | Start of the names of interfaces that an add-on creates itself (`NETWORK_INTERFACE_OWNERS`) |
| Host tunnel     | A tunnel between servers of the customer that IDS / IPS never blocks (`HOST_TUNNELS`)       |

## Special rules

- Other add-ons never change the firewall or the network of a server themselves, they call `applyOwnedChange`.
- Nothing here checks who asks. The calling add-on authorizes its own users.
- Interface owners and host tunnels are contributions: an add-on adds them under `contributes` in its root file.
- Ports that an add-on takes on a server do not belong here. They are the contribution `portClaims` of the host.
