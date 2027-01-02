# @agenstra/provisioning-controller

Orders servers from clouds in the agent controller, sets up an agent manager on them and creates the workspaces.

| Part                                            | Task                                                                                      |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `ServerProvidersService`, `CloudServerProvider` | `PROVISIONING`: all providers, and the one behind every cloud of a contributor            |
| `ServerCatalogService`                          | Providers, server types and locations to choose from                                      |
| `ServerProvisioningService`                     | Order the server, create the workspace, remember both                                     |
| `ProvisionedServersService`                     | Show and delete the server of a workspace                                                 |
| `ServersOfWorkspacesService`                    | `WORKSPACE_DETAILS` and `WORKSPACE_REMOVERS`: the area `workspaces` asks it               |
| `ServerListenersService`                        | Calls what other areas have registered as `PROVISIONED_SERVER_LISTENERS`                  |
| `templates/`                                    | The script that runs on a new server: `agent-manager-host` contains `agent-manager-setup` |

Diagrams: [parts](docs/provisioning-architecture.mmd), [process](docs/provisioning-process.mmd), [sequence](docs/server-provisioning-sequence.mmd).

## Terms

See [`@agenstra/provisioning-api`](../api/README.md).

## Special rules

- The script cannot be tested without costs, so `agent-manager-setup.template.spec.ts` records it. Change the recorded value only together with a change that you want. Servers that exist keep their old script.
- Values from users are quoted for YAML, for the file in the script and for Docker Compose. Never put one in without `listAgentManagerVariables`.
- The secret of an OpenID client never reaches a server.
- If the workspace cannot be created, the server stays at the provider. If a server cannot be deleted, its workspace goes anyway and the staff gets the event `client.deprovision_failed`.
- `ProvisioningProvider` is also implemented by packages outside of this repository. It may only get optional additions.
- The credentials of the clouds are settings of the contributors, in the category `provisioning`.
