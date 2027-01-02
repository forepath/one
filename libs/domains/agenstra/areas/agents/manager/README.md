# @agenstra/agents-manager

Environments (agents) of the agent manager: create, change, start, stop and remove them, list the models of their assistant, and bring a configuration into their container.

## Terms

| Term         | Meaning                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------- |
| Environment  | A container in which an assistant works, with its folder, password and columns in `agents`  |
| Assistant    | Program that works in an environment. Contributors add them (`ASSISTANTS`)                  |
| Worker       | The container of an environment                                                             |
| Egress guard | Container that owns the network of a worker and only lets allowed connections through       |
| Hook         | What another area does in a step of the life of an environment (see `@agenstra/agents-api`) |

## Special rules

- No worker runs without the guard that its policy asks for. `prepareContainer`, `beforeStart` and `beforeRestart` come before the container, and their errors end the action. `AgentLifecycleService` refuses to work when a hook is missing.
- This area knows no other area. What they do belongs in a hook.
- `apps/agenstra/backend-agent-manager/src/agent-lifecycle.spec.ts` records every call of each action. Change a recording only when the change is intended.
- An environment that cannot be created leaves nothing behind: first the container is removed, then what other areas have prepared, then the stored environment.
- The isolation level is chosen once. Nothing ever takes a weaker one by itself.
- The settings only come from the environment of the agent manager.
