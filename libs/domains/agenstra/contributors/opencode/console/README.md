# @agenstra/opencode-console

Pages and dialogs for the configuration of OpenCode, and what the chat shows of its tools and commands.

## Terms

| Term                    | Meaning                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| Layer                   | Global, workspace or environment. Lower layers add to the ones above or replace their values |
| Lock                    | Value of a layer that the layers below cannot change                                         |
| Effective configuration | Result of all layers, which the environments receive                                         |
| Layer files             | Files such as skills and prompts that belong to a layer and are copied into the environments |
| Catalog                 | Known providers with their models, and the registry of MCP servers                           |

## Special rules

- A change is only a draft until it is saved. The editor compares the draft with the stored configuration.
- The editor of a section gets its values from the stores in `components/configuration-editor`, which belong to one editor each.
