# agenstra-backend-util-contributor-host

What a contributor may use from the agent controller of Agenstra, and where it can add something: interfaces, contribution types and helpers. Part of the host API: extensions may use it under a license of their choice.

| Folder           | Content                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------- |
| `contributions/` | `defineAgenstraContributor` and the types `deploymentPipeline` and `contextImport`      |
| `deployments/`   | Contract of a deployment pipeline, and helpers for its requests, errors and logs        |
| `imports/`       | Contract of an import of tickets and knowledge                                          |
| `platform/`      | Tokens for host data, for example `TICKETS`, and their interfaces                       |
| `network/`       | Check of the addresses that administrators enter (`INTEGRATION_ALLOWED_INTERNAL_HOSTS`) |
| `notices/`       | Messages that a provider can send                                                       |

Clouds for new workspaces use `cloudProvider` of `@forepath/shared/backend/util-cloud-providers`, which Decabill has, too.

## Special rules

- A contributor never imports the agent controller. If something is missing, it is added here as an interface with a token, and the application provides it.
- A pipeline names its own special needs: ways to sign in, whether it needs an address, a user name or a workflow. The application knows no pipeline by name.
- Requests to addresses that somebody has entered go through `deploymentRequest` or `assertOutboundIntegrationUrl`, never directly through `fetch`.
