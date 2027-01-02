# @agenstra/agents-api

What other areas know about environments (agents) of the agent manager: their stored columns, their answers for API clients, the progress of long operations, and the hooks with which an area takes part in the life of an environment.

## Terms

| Term        | Meaning                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| Environment | A container in which an assistant works, with its folder, password and columns in the table `agents`         |
| Assistant   | Program that works in an environment. Contributors add them                                                  |
| Hook        | What an area does in a step of the life of an environment, for example the egress guard before the start     |
| Baseline    | Values of variables that were replaced for one environment, so that they come back when the variable is gone |

## Special rules

- An area takes part with `contributes: [AGENT_LIFECYCLE_HOOKS(hook)]` and its key in `AGENT_LIFECYCLE_ORDER`. Both are needed: the agent manager does not start when a listed hook is missing, or when one takes part that is not listed.
- Hooks are called one after the other. An error ends the action. An area whose step may fail catches the error itself.
- `AGENT_LIFECYCLE_HOOK_SOURCE` has the hooks of areas that have no library of their own yet. It goes away with the last one.
- `AGENTS` uses no hooks, so that hooks can use it. `AGENT_DETAILS` and `AGENT_RUNTIME` call hooks.
- An area only changes its own columns with `AGENTS.update`.
- Who changes variables of a container does it in `withAgentEnvironmentLock`.
