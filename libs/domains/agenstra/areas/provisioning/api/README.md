# @agenstra/provisioning-api

What other areas and the console may know about servers that the application orders for workspaces.

| Name                           | For                                                                                          |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `PROVISIONING`                 | Offer a cloud for new servers. The application does this for the clouds of contributors      |
| `PROVISIONED_SERVER_LISTENERS` | Extension point: hear of ordered and deleted servers. Errors of listeners only reach the log |
| `PROVISIONING_EVENTS`          | Names of the events, for webhooks                                                            |
| `PROVISIONING_NOTICES`         | Which of them become notices in the console                                                  |

`NewServer`, `ProvisionedWorkspace`, `ServerInformation`, `ServerProviderInfo`, `ServerType` and `ProviderLocation` are the requests and answers of the routes below `/clients/provisioning` and `/clients/:id/provisioning`.

## Terms

| Term     | Meaning                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| Provider | Who servers are ordered from: a cloud of a contributor, or a package from `DYNAMIC_PROVISIONING_PROVIDERS` |
| Server   | Computer at a provider with an agent manager on it. Its workspace is deleted together with it              |

Workspaces and environments are explained in [`@agenstra/workspaces-api`](../../workspaces/api/README.md).

## Special rules

- Whether a workspace has a server is part of its answer (`isAutoProvisioned`), so nobody has to ask this area.
- Secrets of an order are never part of an event, and only a new API key is part of the answer.
