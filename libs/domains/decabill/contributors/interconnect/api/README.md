# @decabill/interconnect-api

What other add-ons may use of the Interconnect add-on, and where they can add something. The add-on itself is in [`@decabill/interconnect`](../backend/README.md).

## Terms

| Term        | Meaning                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| Network     | Private network of a customer over several servers and devices                                          |
| Member      | A server (or an external device) in a network, with its address there                                   |
| Use         | Something that an add-on runs on a network, for example a swarm. It opens its ports between the members |
| Use release | Takes a server out in order before it loses its networks (`INTERCONNECT_USE_RELEASES`)                  |

## Special rules

- A network stays as long as something uses it.
- Servers take over a use in the background. Ask `membersWithPolicy` before relying on its ports.
- Nothing here checks who asks, except where a caller is passed. The calling add-on authorizes its own users.
