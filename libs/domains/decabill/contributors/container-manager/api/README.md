# @decabill/container-manager-api

What other add-ons may use of the Containers add-on, and where they can add something. The add-on itself is in [`@decabill/container-manager`](../backend/README.md).

## Terms

| Term           | Meaning                                                                                |
| -------------- | -------------------------------------------------------------------------------------- |
| Target         | The server of a service, as `hosts.getTarget` returns it                               |
| Owned project  | A compose project that an add-on manages. Customers see the owner and cannot change it |
| Owned stack    | The same in a swarm. It is saved at once and deployed in the background                |
| Left over      | A project on a server whose owner does not exist any more                              |
| Project owners | Says which owners of an add-on still exist (`CONTAINER_PROJECT_OWNERS`)                |
| Draft          | Files with which the editor for a project or a stack starts in the console             |
| Question       | Something the customer has to decide about a volume before a stack is deployed         |

## Special rules

- Nothing here checks who asks, except `swarms.getSwarm`. The calling add-on authorizes its own users.
- Pass targets on as they come from `hosts.getTarget`. Others are refused.
- Swarms run over networks of Interconnect. Without it there are none. Everything else works.
- In the console ask `CONTRIBUTOR_OFFERS` for `CONTAINER_MANAGER_CONSOLE`, and show `SWARM_VOLUMES_DIALOG` with `decabillOfferedDialog`. Both are missing where the add-on is.
- This library also runs in the browser: nothing here may need Node.
- Compare the `revision` of a stack before and after a save: the state may still be the result of an earlier deploy.
