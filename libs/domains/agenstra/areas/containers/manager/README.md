# @agenstra/containers-manager

Containers of the agent manager: create, change and remove them, run commands in them, read and write files, and find out which isolation levels the host can run.

## Terms

| Term            | Meaning                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| Isolation level | How strongly an environment is separated from its host: `standard`, `sandboxed`, `sandboxed-kvm`, `microvm` |
| Runtime         | Program with which Docker starts containers, for example `runc` or `runsc-systrap`                          |
| Check (probe)   | Containers that the agent manager starts to find out which levels the host can run                          |
| Revision        | Hash over what was found. It changes when the host can do more or less than before                          |
| Overlay         | Environment variables of a container in a volume, so that a change only needs a restart                     |
| Guest root      | Folder `/guest` with the files of the environment in the container around a virtual machine                 |

## Special rules

- There is one connection to Docker for the whole area (`CONTAINER_RUNTIME`).
- Every command in a container goes through `WorkloadExecService`, because in virtual machines it has to run in the machine and not in the container around it.
- Arguments for Docker and scripts are part of the protection. `testing/docker-calls.testing.spec.ts` compares them with recordings. Change a recording only when the change is intended.
- gVisor containers in the network of an egress guard need the runtime with `--network=host`. With the network of gVisor they would go around the guard.
- The settings only come from the environment.
