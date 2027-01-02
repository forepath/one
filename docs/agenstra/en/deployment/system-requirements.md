<!-- nav: System Requirements -->

# System Requirements

Hardware and software requirements for running Agenstra components in development and production. Figures are **starting points** for capacity planning; tune limits from observed CPU, memory, Docker stats, and queue depth.

## Overview

Agenstra has two backend stacks and the agent console frontend:

1. **Agent controller** control plane with BullMQ roles (`api`, `worker`, `scheduler`), PostgreSQL with **pgvector**, Valkey, and **OpenSearch**.
2. **Agent manager** per-workspace runtime on a **Docker host** that spawns agent workload containers (worker).

The console talks only to the controller. The controller proxies agent operations to one or more manager instances.

```mermaid
graph TB
    subgraph "Console host"
        FE[Agent Console SSR]
    end

    subgraph "Controller stack"
        C_API[Controller API]
        C_WRK[Controller Worker]
        C_SCH[Controller Scheduler]
        C_PG[(PostgreSQL pgvector)]
        C_RD[(Valkey)]
        C_OS[(OpenSearch 2)]
    end

    subgraph "Manager host"
        M_API[Manager API]
        M_PG[(PostgreSQL)]
        DOCKER[Docker daemon]
        AW[Agent worker]
    end

    FE --> C_API
    C_API --> C_PG
    C_API --> C_OS
    C_WRK --> C_RD
    C_WRK --> C_OS
    C_SCH --> C_RD
    C_API --> M_API
    M_API --> M_PG
    M_API --> DOCKER
    DOCKER --> AW
```

Agent **worker** containers dominate manager-host sizing. The manager API itself is modest; plan the host for concurrent agents.

## Platform Prerequisites

| Requirement                     | Minimum                                                        | Recommended                                                                           |
| ------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Host OS**                     | Linux amd64 or arm64                                           | Linux amd64 for manager hosts running many agents                                     |
| **Docker**                      | 20.10+ on manager hosts                                        | 24+ with Compose v2                                                                   |
| **Docker Compose**              | 2.0+                                                           | Latest stable                                                                         |
| **Node.js** (local Nx dev only) | 26.13.1                                                        | Match container `NODE_VERSION`                                                        |
| **Docker socket**               | Required on manager (and controller when provisioning locally) | Restrict permissions; see [Container image security](../security/container-images.md) |

Container images use **Node.js 26.13.1** on **debian:trixie-slim**. API images run as `agenstra` (UID **10001**). Frontend servers run as `node` (UID **1000**).

Host path **`/opt/agents`** must exist and be writable by UID **10001** on manager hosts (or rely on entrypoint `chown` after bind mount).

### Optional: gVisor and KVM (sandboxed, sandboxed-kvm and microvm isolation levels)

Manager hosts can additionally offer the **sandboxed**, **sandboxed-kvm** and **microvm** [container isolation levels](../features/container-isolation.md). All are optional; hosts without them run every environment on `runc` (standard).

| Requirement      | Value                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Kernel**       | Linux **5.6** or newer                                                                                                                                                                                                                                                                                                                                          |
| **Architecture** | x86_64 (amd64) or arm64                                                                                                                                                                                                                                                                                                                                         |
| **cgroups**      | cgroup v2 recommended                                                                                                                                                                                                                                                                                                                                           |
| **Docker**       | gVisor registered as additional runtimes (`runsc-systrap`, `--platform=systrap`; for sandboxed-kvm also `runsc-kvm`, `--platform=kvm`); default runtime stays `runc`                                                                                                                                                                                            |
| **KVM**          | Not required for **sandboxed** (`systrap` works on ordinary cloud VMs without nested virtualization). Required for **sandboxed-kvm** and **microvm**: hardware virtualization exposed to the host (`/dev/kvm`; Intel VT-x / AMD-V on bare metal, or nested virtualization in a VM). microvm needs no host packages (libvirt / QEMU ship in its container image) |

Plan some extra CPU and memory headroom per sandboxed agent: gVisor adds memory for its Sentry and gofer processes and slows filesystem-metadata- and network-heavy work (for example `npm install`, large builds). The KVM platform is fastest on bare metal; under nested virtualization it can be slower than systrap for system-call- and network-heavy work. A microVM environment needs about 384 MiB on top of its guest memory and some disk for the microVM worker image (the worker image plus the launcher).

## Controller Stack

### PostgreSQL (pgvector)

Stores clients, tickets, knowledge embeddings, statistics, and egress events.

| Profile             | vCPU | Memory | Disk     | Notes                                      |
| ------------------- | ---- | ------ | -------- | ------------------------------------------ |
| Local / staging     | 1    | 2 GiB  | 15 GiB   | Default compose (`pgvector/pgvector:pg16`) |
| Production (small)  | 2    | 4 GiB  | 50 GiB   | Few workspaces, moderate knowledge corpus  |
| Production (medium) | 4    | 8 GiB  | 100+ GiB | Large embedding indexes and ticket history |

Embedding reindex jobs increase CPU and I/O on Postgres during knowledge imports.

### Valkey 9 (or Redis 7.2+)

BullMQ for controller background jobs. The default Compose file ships Valkey (the open-source Redis drop-in) with AOF enabled; a Redis 7.2+ server works equally well.

| Profile         | vCPU | Memory  | Disk  | Notes                                          |
| --------------- | ---- | ------- | ----- | ---------------------------------------------- |
| Local / staging | 0.5  | 512 MiB | 1 GiB |                                                |
| Production      | 1    | 1-2 GiB | 5 GiB | Completed jobs retained for Bull Board history |

### OpenSearch 2

Full-text search indexes for agent console list/search UIs (tickets, clients, knowledge, audit tables, and related entities). Default Compose uses `opensearchproject/opensearch:2.19.1` single-node with the security plugin disabled for local development. Production must keep OpenSearch private (no public exposure), use TLS and credentials from secrets, and plan disk for index growth and reindex I/O.

| Profile         | vCPU | Memory  | Disk    | Notes                                                             |
| --------------- | ---- | ------- | ------- | ----------------------------------------------------------------- |
| Local / staging | 1    | 1 GiB   | 5 GiB   | JVM heap ~512 MiB; default host port **9200**                     |
| Production      | 2    | 2-4 GiB | 20+ GiB | Knowledge and ticket corpora dominate size; reindex jobs add load |

Controller API and worker roles both query and update indexes. Periodic `search-reindex` jobs keep indexes current after upgrades.

### Controller API (`QUEUE_ROLE=api`)

HTTP **3100** (REST `/api/`, Socket.IO namespaces under `/socket/`, VNC `/socket/vnc`, Engine.IO `/socket.io/`), migrations, optional Bull Board.

| Profile         | vCPU | Memory limit | Notes                                                |
| --------------- | ---- | ------------ | ---------------------------------------------------- |
| Local / staging | 1    | 2 GiB        |                                                      |
| Production      | 1-2  | 2-4 GiB      | Scale for concurrent console users and proxy traffic |

### Controller Worker (`QUEUE_ROLE=worker`)

Processes unit jobs: context import, **knowledge embedding reindex**, egress event ingestion, isolation capability refresh, autonomous ticket automation. Every queue has its own number of parallel jobs (see [Queues](./background-jobs.md#queues)).

| Profile         | vCPU | Memory limit | Notes                                             |
| --------------- | ---- | ------------ | ------------------------------------------------- |
| Local / staging | 1    | 2 GiB        | Lower concurrency on laptops                      |
| Production      | 2-4  | 4-8 GiB      | Embedding and import batches are CPU/memory heavy |

Scale worker replicas horizontally. Keep **`QUEUE_WORKER_CONCURRENCY_<QUEUE>`** aligned with CPU and embedding provider rate limits.

### Controller Scheduler (`QUEUE_ROLE=scheduler`)

Registers repeatable coordinators only. **One** scheduler per Valkey key prefix.

| Profile          | vCPU     | Memory limit   | Notes                    |
| ---------------- | -------- | -------------- | ------------------------ |
| All environments | 0.25-0.5 | 512 MiB, 1 GiB | Singleton per deployment |

## Agent Manager Host

The manager API orchestrates Docker containers; it does not replace Docker host capacity for agents.

### Manager PostgreSQL

Agent metadata, chat history, deployment runs, and egress guard events.

| Profile         | vCPU | Memory  | Disk   | Notes                                     |
| --------------- | ---- | ------- | ------ | ----------------------------------------- |
| Local / staging | 1    | 1-2 GiB | 15 GiB |                                           |
| Production      | 2    | 2-4 GiB | 50 GiB | Grows with agents and deployment run logs |

### Manager API

HTTP **3000** (REST `/api/`, Socket.IO `/socket/agents`, VNC `/socket/vnc`, Engine.IO `/socket.io/`), Docker socket mount.

| Profile         | vCPU | Memory limit | Notes                                          |
| --------------- | ---- | ------------ | ---------------------------------------------- |
| Local / staging | 1    | 1-2 GiB      |                                                |
| Production      | 1-2  | 2 GiB        | Size for Docker API churn, not agent workloads |

Align image **`DOCKER_GID`** with the host `docker` group GID at build time.

### Per-Agent Workload Containers

Spawned dynamically per agent. Typical agents use a **worker** container.

| Container image           | vCPU (per agent) | Memory limit (per agent) | Disk (per agent)                               | Notes                                                            |
| ------------------------- | ---------------- | ------------------------ | ---------------------------------------------- | ---------------------------------------------------------------- |
| `agenstra-manager-worker` | 2                | 2-4 GiB                  | 10-50 GiB workspace under `/opt/agents/{uuid}` | Includes OpenCode, Nx, Git; builds and `npm install` spike usage |

Idle agent workers still consume baseline memory; stop agents when not in use.

### Manager Host Totals (planning)

Add manager API, manager Postgres, and Docker overhead (~1-2 GiB) to per-agent totals.

| Agents (worker each) | Host vCPU | Host memory | Host disk |
| -------------------- | --------- | ----------- | --------- |
| 1                    | 4-6       | 12-16 GiB   | 50 GiB    |
| 3                    | 8-12      | 24-32 GiB   | 120 GiB   |
| 5                    | 12-16     | 32-48 GiB   | 200 GiB   |

For production manager-only hosts, cloud sizes such as Hetzner **`cx21`** (2 vCPU, 4 GiB) fit **API + Postgres only**; add agents only on larger instances (for example **`cx31`** or above per active agent). See **[Server Provisioning](../features/server-provisioning.md)** for provider size labels.

## Frontend Agent Console

| Application   | Image                     | vCPU | Memory limit   | Default port |
| ------------- | ------------------------- | ---- | -------------- | ------------ |
| Agent console | `agenstra-console-server` | 0.5  | 512 MiB, 1 GiB | **4100**     |

Optional branded billing UI (`agenstra-billing-console-server`, **4103**) uses the same sizing when deployed alongside the console; it is not required for core agent workflows.

Monaco Editor and chat run in the **browser**. Recommend **4 GiB+** client RAM for comfortable IDE use. Initial bundle budget warns at **500 KB** (errors at **5 MB**).

## Mixed and Local Development Host

Full local stack: controller Compose (API, worker, scheduler, Postgres, Valkey), manager Compose (API, Postgres, Docker socket), frontend console, and **one** agent:

| Resource | Minimum     | Comfortable  |
| -------- | ----------- | ------------ |
| vCPU     | 8           | 12           |
| Memory   | 16 GiB      | 24 GiB       |
| Disk     | 80 GiB free | 120 GiB free |

Use **`QUEUE_ROLE=all`** on the controller only for lightweight API testing; prefer split roles when running background jobs locally.

## Production Sizing Examples

### Controller-only deployment (no local agents)

| Service               | vCPU   | Memory       |
| --------------------- | ------ | ------------ |
| API (1-2 replicas)    | 2 each | 2-4 GiB each |
| Worker (1+ replicas)  | 2 each | 4 GiB each   |
| Scheduler (1 replica) | 0.5    | 1 GiB        |
| PostgreSQL pgvector   | 2      | 4 GiB        |
| Valkey                | 1      | 1 GiB        |
| Agent console         | 0.5    | 1 GiB        |

Managers run on separately provisioned hosts per client/workspace.

### Single manager host with two active agents

| Service                | vCPU      | Memory        |
| ---------------------- | --------- | ------------- |
| Manager API + Postgres | 2         | 4 GiB         |
| Two agent stacks       | 8         | 12-16 GiB     |
| **Host total**         | **10-12** | **16-20 GiB** |

## Network and External Dependencies

| Dependency                | Controller | Manager  | Notes                                                        |
| ------------------------- | :--------: | :------: | ------------------------------------------------------------ |
| PostgreSQL                |    Yes     |   Yes    | Separate databases per stack                                 |
| Valkey                    |    Yes     |    No    | Controller BullMQ only                                       |
| Docker socket             |  Optional  |   Yes    | Required for agent lifecycle                                 |
| OIDC / SAML IdP / API key |  Optional  | Optional | Match `AUTHENTICATION_METHOD`                                |
| SMTP                      |  Optional  |    -     | Mailhog in local controller compose                          |
| Cloud provider APIs       |  Optional  |    -     | Server provisioning from controller                          |
| Provider API keys         |     -      | Optional | Agent workload credentials as required by OpenCode / plugins |
| Outbound HTTPS            |    Yes     |   Yes    | Proxied agent and provider traffic                           |

Ingress: expose console (**4100** or TLS terminator), controller (**3100**) and manager (**3000**) with `/api/`, `/socket/`, and `/socket.io/` proxied to each service `PORT`. Restrict Bull Board (`/admin/queues` on controller **3100**) to operations networks.

## Related documentation

- **[Operator Runbook](./operator-runbook.md)** Install capacity, verification, and day-2 checklists
- **[Docker Deployment](./docker-deployment.md)** Compose layout and socket mounts
- **[Background Jobs](./background-jobs.md)** Controller queue roles and concurrency
- **[Production Checklist](./production-checklist.md)** Set container limits before go-live
- **[Agent Management](../features/agent-management.md)** Per-agent containers
- **[Server Provisioning](../features/server-provisioning.md)** Cloud instance sizes for managers
- **[Components](../architecture/components.md)** Ports and relationships

---

_For variables that affect scheduler batch sizes and worker load, see **[Environment Configuration](./environment-configuration.md)**._
