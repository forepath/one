# @agenstra/opencode-controller

Configuration of OpenCode in the agent controller: layers, files, catalogs of providers and MCP servers, and the sign-in to MCP servers. It keeps the environments up to date.

## Terms

| Term                    | Meaning                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| Layer                   | Global, workspace or environment. Lower layers add to the ones above or replace their values |
| Lock                    | Value of a layer that the layers below cannot change                                         |
| Effective configuration | Result of all layers, which the environments receive                                         |
| Layer files             | Files such as skills and prompts that belong to a layer and are copied into the environments |
| Catalog                 | Known providers with their models, and the registry of MCP servers                           |

## Special rules

- The names of tables, settings, jobs, queues, permissions and addresses are older than this library. They never change.
- The manager part of OpenCode applies the effective configuration. Both parts use the same rules from `util-opencode-config`.
