# @decabill/agenstra-manager

The agent manager of Agenstra on a server of its own.

## Terms

| Term      | Meaning                                         |
| --------- | ----------------------------------------------- |
| Isolation | gVisor, in which the environments of agents run |

## Special rules

- The manager has no user accounts, so orders with `users` get an API key.
- The script has to fit into the user data of Hetzner (32 KB) without compression.
- Updates also refresh the isolation on servers that exist already.
