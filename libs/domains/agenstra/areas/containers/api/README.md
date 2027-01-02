# @agenstra/containers-api

Isolation levels of containers: their names and order, the rules for choosing one, and the Docker runtimes behind them. The agent manager, the agent controller and the console use it.

## Terms

| Term            | Meaning                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| Isolation level | How strongly an environment is separated from its host: `standard`, `sandboxed`, `sandboxed-kvm`, `microvm` |
| Runtime         | Program with which Docker starts containers, for example `runc` or `runsc-systrap`                          |
| Check (probe)   | Containers that the agent manager starts to find out which levels the host can run                          |
| Revision        | Hash over what was found. It changes when the host can do more or less than before                          |

## Special rules

- The defaults of the runtime names are the ones that `util-container-runtime` registers on a host. A test in `@agenstra/containers-manager` compares them.
- Nothing in here reads the environment. Who has other names passes them on (`resolveIsolationRuntimes`).
- A level that is not available is an error, never a reason to take a weaker one.
- The interfaces for working with containers use streams and buffers of Node. They are in `util-contributor-host`, next to `AGENT_CONTAINERS`.
