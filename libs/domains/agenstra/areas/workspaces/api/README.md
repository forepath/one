# @agenstra/workspaces-api

What other areas may know and do with workspaces, and how they reach the agent manager behind one.

| Token                      | For                                                                 |
| -------------------------- | ------------------------------------------------------------------- |
| `WORKSPACES`               | Read the records, without credentials and without checking who asks |
| `WORKSPACE_ACCESS`         | Check who may read or change a workspace, and list those of a user  |
| `WORKSPACE_ADMINISTRATION` | Create and remove a workspace, for example together with a server   |
| `WORKSPACE_AGENTS`         | Whether an environment belongs to a workspace                       |
| `WORKSPACE_ISOLATION`      | Choose the isolation level of a new environment                     |
| `AGENT_MANAGER`            | Send a request to the agent manager of a workspace                  |
| `AGENT_MANAGER_SOCKETS`    | Address check, sign-in and encryption for live connections to it    |
| `AGENT_MANAGER_STATES`     | Ask all agent managers now how they are                             |
| `ENVIRONMENT_REQUESTS`     | The short form of `AGENT_MANAGER` that contributors use             |

## Terms

| Term            | Meaning                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| Workspace       | Connection to one agent manager, with the people who may use it. Called `client` in addresses, tables and events |
| Agent manager   | Program on a computer of the user that runs the environments                                                     |
| Environment     | Container or virtual machine with one agent. Called `agent` in addresses                                         |
| Isolation level | How strictly an environment is separated from its computer                                                       |

## Extension points

Workspaces do not know who belongs to them. Whoever stores something for a workspace registers it with `contributes`:

- `WORKSPACE_DETAILS` adds fields to the answer, for example whether the application has ordered the server.
- `WORKSPACE_LISTENERS` hear of every created, changed and removed workspace, in the order of the registered areas. Errors only reach the log.
- `WORKSPACE_REMOVERS` may take over the deletion, for example to delete the server first. Their errors stop it.

## Special rules

- `WORKSPACES` checks no rights. Ask `WORKSPACE_ACCESS` first in every route.
- Whoever uses an environment from an address checks with `WORKSPACE_AGENTS` that it belongs to the workspace. One agent manager can serve several workspaces. Routes of the form `clients/:id/agents/:agentId` are checked already.
- For a live connection: `getAuthorization`, `assertAddress`, then `secure`. Never leave one out.
- Whoever changes something that `WORKSPACE_DETAILS` adds to the answer calls `announceChange` of `WORKSPACE_ADMINISTRATION` afterwards, so open consoles load the workspace again.
- `MANAGER_STATE_STORE` comes from the application.
