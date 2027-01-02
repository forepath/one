# @decabill/application-store

Applications that customers install on their servers and in their swarms: a service add-on with a catalog of signed templates. The pages are in [`@decabill/application-store-console`](../console/README.md), the part for other add-ons in [`@decabill/application-store-api`](../api/README.md). The format of the templates is in `libs/domains/decabill/shared/util-app-store`.

## Terms

| Term         | Meaning                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------ |
| Repository   | A Git repository with templates and a signed index                                               |
| Template     | One version of an application: manifest, compose file and icon                                   |
| Installation | An application on a server or in a swarm, with its settings                                      |
| Operation    | One change of an installation (install, update, restart, remove …), worked off in the background |
| Plan         | What an installation will look like: values, secrets, ports, hostnames and rendered files        |
| Binding      | How an endpoint is reached: a hostname, a port, or the connection to another application         |
| Gateway      | The Traefik project that serves the hostnames of a server                                        |
| Web entry    | The servers of a swarm that take its web traffic                                                 |
| Cleanup      | Something left on a server that could not be reached. It is removed later                        |

## Special rules

- Containers and Network have to be active on the same service. DNS is optional (`DNS_MANAGER_API`): without it there are no hostnames in zones of the customer.
- Only templates whose index has a valid signature (Ed25519) of a trusted key are offered.
- Rendered files of existing installations must not change without a reason: a changed file restarts the application. `app-store-rendering.service.spec.ts` compares them with fixed hashes.
- New fields of a manifest stay optional, because older templates do not have them.
- Secrets are encrypted in the database and never part of events, emails, the history or logs.
- Every installation has one operation at a time. Data is only deleted when the customer has asked for it.
- `spec/openapi.yaml` is merged into the description of the billing API.
