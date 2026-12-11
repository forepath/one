<!-- nav: Container Images -->

# Container image security

This page documents **first-party Docker images**: runtime users, bind mounts, and entrypoints that drop privileges. It complements **[Operational hardening](./operational-hardening.md)** and **[Docker deployment](../deployment/docker-deployment.md)**.

For image build targets and registry names, see **[Backend Agent Manager](../applications/backend-agent-manager.md)** (`project.json` / `Dockerfile.*`).

## Runtime users

| Image family                                             | User       | Default UID/GID | Notes                                   |
| -------------------------------------------------------- | ---------- | --------------- | --------------------------------------- |
| Manager/controller **API**, **worker**                   | `agenstra` | **10001**       | `ARG APP_UID` / `APP_GID` at build time |
| Frontend **server** images (agent console, portal, docs) | `node`     | **1000**        | Alpine-based SSR images                 |

Application processes do **not** run as root. Entrypoints may start as root only long enough to perform privileged bootstrap (`chown`, docker socket GID sync), then **`runuser`** / **`sg`** drops to `agenstra` before Node or OpenCode starts. Images do **not** install `sudo` or sudoers allowlists.

## Agent workload bind mounts

When the agent manager creates an agent, it bind-mounts host paths into child containers (`AgentsService`):

| Host path            | Container path                      | Access        | Used by          |
| -------------------- | ----------------------------------- | ------------- | ---------------- |
| `/opt/agents/{uuid}` | Provider **`basePath`** (see below) | Read/write    | Primary worker   |
| `/opt/agents`        | `/opt/workspace`                    | **Read-only** | All of the above |

Inside a worker, each environment's working directory therefore appears as `/opt/workspace/<mount id>` (the host
directory name, not the environment id). Agents map mount ids to environments of their workspace with the
`agenstra_context_mounts` tool ([Agent Context MCP](../ai-agents/context-mcp.md#workspace-mounts)); directories of
agents outside the workspace are never described.

### Trust domain: one agent manager

**One agent manager is one trust domain.** The read-only `/opt/workspace` mount is the whole host `/opt/agents` tree,
so every agent can read the working directories of **all** environments hosted by the same manager, including
environments of other workspaces (only their description is limited to the agent's own workspace). This is a
deliberate design decision (cross-environment context for agents); the mount stays read-only, so agents cannot modify
other environments. Consequences for operators:

- Host environments of different tenants, teams or confidentiality levels on **separate agent managers** (or separate
  hosts). Workspaces on one manager must be allowed to read each other's code and files.
- Do not keep secrets in environment working directories (`.env` files, credentials checked into a clone): every
  agent of the manager can read them through `/opt/workspace`.
- Per-agent secrets that the manager passes to the agent (provider API keys, MCP `secretEnv`, Git credentials of
  that agent, proxy settings) are **readable by that agent by design**: the agent needs them to work and can print its
  own process environment. They are not readable by other agents (they live in the agent's process environment and
  its private `$HOME`, not under `/opt/agents`). Use scoped, revocable tokens for them.
- Workspace-wide Git credentials (`GIT_TOKEN` / `GIT_PASSWORD` / `GIT_PRIVATE_KEY`) only reach workers whose
  repository is on the host of `GIT_REPOSITORY_URL`; see [Environment configuration](../deployment/environment-configuration.md#git-repository-configuration).

**Console warning for shared managers.** Workspaces whose endpoints point at the same agent manager (compared
normalized: scheme and host lower-cased, default port and trailing slashes ignored) share one trust domain. The
agent-controller reports `sharedManagerWorkspaceCount` (number of **other** workspaces on the same manager) on the
workspace response to administrators (global admin / manager sessions and API key authentication); the console shows
a warning in the **Edit workspace** dialog when it is above 0. Regular users never receive the field.

**Agents of other workspaces are not addressable.** Even when several workspaces share a manager, the controller only
relays socket events, statistics and chat webhooks for agents that the selected workspace created (its stored agent
credentials); a `forward` naming another agent is rejected before anything is recorded or relayed.

### Agent worker hardening

The manager creates worker containers with:

- **`no-new-privileges`**: setuid binaries and file capabilities cannot raise privileges inside the worker. The
  entrypoint is unaffected (it starts as root and only drops privileges with `runuser`). Custom images whose agents
  rely on `sudo` can opt out with `AGENT_CONTAINER_NO_NEW_PRIVILEGES=false`.
- **`PidsLimit`** `AGENT_CONTAINER_PIDS_LIMIT` (default `4096`) against fork bombs.
- Optional **memory** (`AGENT_CONTAINER_MEMORY_BYTES`) and **CPU** (`AGENT_CONTAINER_NANO_CPUS`) limits; unset means
  unlimited so existing installations keep their behaviour.

Existing workers receive missing settings when they are next recreated. MicroVM launchers keep their own fixed host
configuration (`no-new-privileges` included). Commands the manager runs inside workers (`docker exec`) are bounded as
well: their output is capped (`AGENT_EXEC_MAX_OUTPUT_BYTES`, default 16 MiB), they time out (`AGENT_EXEC_TIMEOUT_MS`,
default 15 minutes; Git clones and network operations use longer limits), and the manager never logs their arguments
(only the executable and the argument count). Secret material such as SSH keys, `.netrc` content and CA certificates
is passed to the container on stdin, never in argv.

Terminal sessions opened through the manager WebSocket are scoped to the socket that created them: the session id a
client chooses is only unique per socket, so a client cannot address, replace or close another client's terminal.

**Provider `basePath`:**

| Agent type | Primary image             | `basePath` | Git clone target |
| ---------- | ------------------------- | ---------- | ---------------- |
| `opencode` | `agenstra-manager-worker` | `/app`     | `/app`           |

The per-agent **egress guard** sidecar uses its own image (`agenstra-manager-egress-guard`, built by the `egress-guard-container-image` target); it is not an agent type.

Worker containers of **sandboxed** and **sandboxed-kvm** environments run the same worker image on the gVisor runtime (`runsc-systrap` or `runsc-kvm`, or their `-hostnet` variants) instead of `runc`; images, users and bind mounts are unchanged. **microvm** environments run `agenstra-manager-worker-microvm` instead: a Debian launcher root (libvirt, QEMU, virtiofsd, a pinned Debian cloud kernel) with the unchanged worker image below `/guest` (built in the same release from the same worker image, `Dockerfile.worker-microvm`). The launcher runs as root with a reduced capability set; the VMM runs as the unprivileged `agenstra-vmm` user (uid 10930). The manager's isolation probe uses the worker image as well (`AGENT_ISOLATION_PROBE_IMAGE` to override) and checks volume file operations and non-root `exec` on each runtime. See [Container Isolation Levels](../features/container-isolation.md).

Each agent worker mounts its host directory at the provider **`basePath`** (typically `/app`).

### Host directory ownership

Docker may create missing bind-mount sources on the host as **root-owned** directories. The worker entrypoint runs as root, executes **`chown -R ${APP_UID}:${APP_GID} /app`**, then drops to `agenstra` for `opencode serve`. Provider config directories created after start are fixed with Docker **`exec` as UID 0** from the manager API (`AgentsService`), not via in-container `sudo`. Operators should still provision **`/opt/agents`** with appropriate host permissions in production (for example ownership **10001:10001** or a dedicated group).

### Entrypoints outside masked paths

Entrypoint scripts live under **`/usr/local/bin/docker-entrypoint.sh`**, not under bind-mounted workspace paths (for example `/app`), so a workspace mount cannot hide the container startup script.

### Managed environment volume

Worker images labelled `io.agenstra.environment-mount="1"` receive their environment from a per-agent Docker **named volume** (`agenstra-env-<id>`), mounted at **`/etc/agenstra/environment`**. Environment files are never placed under the shared, read-only `/opt/agents` tree.

- The image creates the mount point as **`root:root` `0700`**. The manager writes `environment` as **`root` `0600`**, so the `agenstra` user cannot read the file (it only sees its own process environment).
- The entrypoint (root) loads the file only when it is a regular file and not a symlink, and only accepts entries whose name matches `^[A-Za-z_][A-Za-z0-9_.-]*$` (the manager enforces the same rule). This rejects option-like entries and exported Bash functions (`BASH_FUNC_name%%`).
- Agent-controlled entries are **never exported to the root phase**. The entrypoint runs its root commands with a fixed system `PATH` (`/usr/sbin:/usr/bin:/sbin:/bin`), so binaries planted in agent-writable `PATH` directories or variables such as `BASH_ENV`, `LD_PRELOAD` or `PATH` cannot run code as root. The entries are passed to `runuser … -- /usr/bin/env -- PATH=<image PATH> NAME=value …` only after privileges are dropped. Only a fixed allow-list of entrypoint settings (`APP_UID`, `APP_GID`, `OPENCODE_SERVER_*`, `VNC_*`) is read into unexported shell variables.
- Secrets no longer appear in `docker inspect` (`Config.Env`) for such containers. Commands the manager runs via `docker exec` receive the environment through the exec API's `Env` field, not argv.
- The manager only removes volumes with the `agenstra-env-` prefix, and caps the size of the file it reads back (4 MiB).

Custom worker images must provide the same contract to opt in: the label, the root-only directory, and an entrypoint loader equivalent to the one in `apps/agenstra/backend-agent-manager/worker-desktop/docker-entrypoint.sh`. Images without the label keep the legacy behaviour (Docker `Env`, recreate on change).

## Privilege model (no sudo)

Backend images follow the same pattern as Decabill billing API:

1. **Entrypoint as root** — perform bootstrap that requires privilege.
2. **Drop privileges** — `runuser -u agenstra` (and `sg docker` when the Docker socket is mounted) before starting the application.

| Image                               | Root bootstrap                                                    | Application user                   |
| ----------------------------------- | ----------------------------------------------------------------- | ---------------------------------- |
| **worker**                          | `chown` on `/app` bind mount                                      | `agenstra` (OpenCode)              |
| **Manager API**, **controller API** | Align in-container `docker` group GID with `/var/run/docker.sock` | `agenstra` + `docker` group (Node) |

**Layer VFS absolute paths** (for example `/opt/skills/…`): the agent manager installs these with Docker **`exec` as UID 0** from the API host, keeps **root ownership**, and sets mode **`u=rwX,go=rX`** so OpenCode (`agenstra`) can **read** them but cannot rewrite injected context. Workspace-relative paths under `/app` stay as the runtime user. These root installs are only reachable through the manager's controller-internal **`/api/agents/:agentId/system-files`** API (used for OpenCode layer files and `/opt/agenstra/context` attachments); system paths must not traverse symlinks (checked race-safely while walking the parent chain with `cd -P`; files are staged in a private root-owned `0700` directory before `mv -fT`), protected system trees such as `/etc`, `/usr` or `/root` are rejected, and root execs run via `/usr/bin/env -i` with a fixed system `PATH` and cleared loader/libc hooks (`LD_PRELOAD`, `LD_DEBUG_OUTPUT`, `GLIBC_TUNABLES`, …), so root never writes through an agent-planted link or runs an agent-planted binary. Injected entries are only immutable for the agent where their whole parent chain is root-owned (for example `/opt/agenstra/context`); under agent-owned directories such as `~/.config/opencode` the agent can still delete or replace them (integrity limit, not an escalation).

**User file API** (`/api/agents/:agentId/files`, proxied as `/api/clients/:id/agents/:agentId/files`): confined to the agent workspace. Paths are resolved lexically (absolute paths only inside `/app`, no `..`) and then canonically inside the container (`realpath`), rejecting parent or target symlinks that leave the workspace. Every command — including reads, which use `cat` instead of `docker cp`/`getArchive` (daemon privileges) — runs as **`agenstra`**, so root-only files such as `/etc/agenstra/environment` and root-owned injected configuration cannot be read, modified or deleted through it.

**Operator check** (after rebuild):

```bash
docker exec -u agenstra <worker-or-api> which sudo   # expect: empty / not found
docker exec <worker> id -u                           # expect: 0 only for the entrypoint PID briefly; app is agenstra
# Confirm OpenCode/Node runs as agenstra (e.g. ps inside a ready container)
```

## Manager and controller API images

- The **egress guard** image (`agenstra-manager-egress-guard`, Alpine) runs a root supervisor (tini) with Squid as UID `10901` and dnsmasq as UID `10902`; the manager creates it with all capabilities dropped except `NET_ADMIN`, `NET_BIND_SERVICE` (lets Squid keep `NET_ADMIN` to mark its upstream sockets), `SETUID`/`SETGID`, `CHOWN`, `DAC_OVERRIDE`, `FOWNER` and `KILL`, `no-new-privileges`, IPv6 disabled and no host ports other than the agent's forwarded ports. See [Egress Filtering](../features/egress-filtering.md).
- Mount **`/var/run/docker.sock`** only when the service must create agent containers on the host.
- Build-time **`DOCKER_GID`** (default **995**) should match the host `docker` group when known at build time:
  `stat -c '%g' /var/run/docker.sock`
- Entrypoint (as root): if the socket is present, sync the `docker` group GID, add `agenstra` to `docker`, then start Node via **`runuser`** + **`sg docker`** so socket access is effective without leaving Node as root.
- Secrets (database, OIDC / SAML, `STATIC_API_KEY`, etc.) are supplied at **deploy time**, not as default `ENV` in the image.
- **`VERSION`** is baked at image build time (`ARG`/`ENV`, `--build-arg VERSION=$VERSION`). Release sets it from semantic-release (`release.yml` after `needs: publish`). Runtime `VERSION` / `APP_VERSION` may override.
- Debian-based images (`Dockerfile.api`, worker) run `apt-get upgrade` after `apt-get update` so OS packages such as `perl-base` pick up Debian security fixes newer than the published base tag.
- Ownership in images prefers **`APP_UID` / `APP_GID`** for `COPY --chown` and build-time `chown`; the login name remains **`agenstra`**.

## Image tags

Every release pushes each image under two tags:

| Tag               | Points to                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `:<x.y.z>`        | That stable release (immutable)                                                          |
| `:latest`         | The newest **stable** release                                                            |
| `:<x.y.z>-rc.<n>` | That release candidate (immutable)                                                       |
| `:rc`             | The newest **release candidate** (published from the `rc` branch; never moves `:latest`) |

Release candidates are GitHub prereleases (`v<x.y.z>-rc.<n>`), so the in-product update check never offers them to stable installs. Pin production deployments to `:<x.y.z>` (or its digest from the signed release manifest) rather than `:latest`.

## Coordinated upgrades

Deploy **manager API and worker** images from the **same release tag** when user IDs, home paths, or mount layouts change. Mismatched tags can break shared volumes.

## Related documentation

- **[Operational hardening](./operational-hardening.md)** Summary table and cross-links
- **[Container isolation levels](../features/container-isolation.md)** gVisor and microVM runtimes for stronger isolation
- **[Docker deployment](../deployment/docker-deployment.md#container-security-images)** Compose and `DOCKER_GID`
- **[Production checklist](../deployment/production-checklist.md)** Pre-flight checks
- **[Environment configuration](../deployment/environment-configuration.md)** Per-provider image env vars
