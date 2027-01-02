# @decabill/container-manager-console

The service tab of the Containers add-on, and the pages of the swarms. The API is in [`@decabill/container-manager`](../backend/README.md), where its terms are explained.

## Terms

| Term       | Meaning                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------- |
| Resource   | A container, image, volume, network or project in the list of the tab                     |
| Row        | A resource as the list shows it, with the text the search looks at                        |
| Fact       | One line of the details of a resource                                                     |
| Draft      | Files another add-on hands over. The editor of the tab or of the stacks takes them once   |
| Local data | Volumes of a swarm that are on one server. An action that stops their services asks first |
| Recovery   | New start of a swarm that has lost the majority of its managers                           |

## Special rules

- The store holds what the tab shows. The pages of the swarms keep their state themselves, because several swarms can be open.
- The parts of the tab share `ContainerManagerTabStore` and `ContainerActionsStore`, which belong to one tab each.
- Drafts hold secrets: they stay in memory, for a few minutes at most.
- Something that another add-on owns is shown, but locked. What is left over from a removed one can be deleted.
- A question about volumes goes back to the API as it was shown. If it is another one by then, nothing happens.
