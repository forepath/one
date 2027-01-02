# @agenstra/workspaces-controller

Workspaces in the agent controller: the routes below `/clients`, the access rules, the client for agent managers, and what the computers of the workspaces can run.

| Service                                                                              | Task                                                                |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `WorkspaceAccessService`                                                             | `WORKSPACE_ACCESS`: who may read, change and delete which workspace |
| `WorkspaceListService`, `WorkspaceAnswersService`                                    | Find workspaces, and put together what the caller sees of them      |
| `WorkspaceChangesService`, `WorkspaceCredentialsService`                             | Create, change and delete, and everything about credentials         |
| `AgentManagerClient`                                                                 | `AGENT_MANAGER`: every request to an agent manager                  |
| `AgentManagerInstanceScrapeService`                                                  | State of the agent managers for the page with updates               |
| `IsolationSummariesService`, `IsolationObservationsService`, `IsolationPlansService` | Show, remember and choose isolation levels                          |
| `WorkspaceHooksService`                                                              | Calls what other areas have registered                              |

## Terms

See [`@agenstra/workspaces-api`](../api/README.md).

| Term     | Meaning                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------- |
| Snapshot | What the computer of a workspace offered when it was checked last. Shown while it does not answer |

## Special rules

- Accounts, workspaces and memberships are tables of the identity library. This area only owns `client_isolation_snapshots`.
- Every address of an agent manager is checked before anything is sent, and the connection only goes to the address that was checked. `CLIENT_ENDPOINT_*` variables are not on the settings page, because whoever can change them can reach the internal network.
- If the address or the kind of sign-in changes, the credentials have to be entered again, so that nobody can send stored ones to another computer.
- `ClientAgentMembershipAccess` protects the agent routes of the whole application, also those of other areas and contributors.
- Live notices only reach people who may see the workspace. The snapshots are saved with queries, so `IsolationObservationsService` sends their notices itself.
- Saving and deleting a workspace is protected with `X-Entry-Version`.
