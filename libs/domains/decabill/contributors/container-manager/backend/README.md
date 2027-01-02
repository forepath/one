# @decabill/container-manager

Docker on customer servers: a service add-on for containers, compose projects and swarms. The part for other add-ons is in [`@decabill/container-manager-api`](../api/README.md).

## Terms

| Term      | Meaning                                                                                  |
| --------- | ---------------------------------------------------------------------------------------- |
| Overview  | Containers, images, volumes, networks and projects of a server, read live                |
| Project   | A compose project. Decabill keeps the file of those that it has deployed                 |
| Owner     | Another add-on that manages a project or a stack. Customers see it, but cannot change it |
| Swarm     | A Docker swarm of several servers of one customer, in a private network                  |
| Node      | A server in a swarm, with its role (manager or worker)                                   |
| Stack     | A compose file that runs in a swarm                                                      |
| Volume    | Local data of a stack, pinned to one server (or to each server for global services)      |
| Copy      | The folder of a volume on one server                                                     |
| Question  | A decision about a volume that the customer has to make before the stack is deployed     |
| Reconcile | The job that compares a swarm with its servers and does the next step                    |

## Special rules

- Swarms need a private network of Interconnect (`INTERCONNECT_API`, optional). Everything else works without it.
- Only one process works on a swarm at a time. It holds a lease in the database and extends it while it works.
- Data is never deleted or replaced without an answer of the customer. A server that could not be searched counts as one that may have data.
- A service starts only on a server where its data was seen and is not locked.
- Scripts are built from checked values only. Changed scripts have to understand the folders and labels that older ones have left on servers.
- Compose files come from customers and may be built to take long. They are read in a worker thread with a limit of time and size.
- `spec/openapi.yaml` is merged into the description of the billing API.
