<!-- nav: Containers -->

# Containers

First-party Decabill add-on module that shows every Docker resource of a service's host (compose projects, containers, images, volumes, networks) on the [service details](./service-details.md) page, with usage history, logs and basic actions.

The Containers add-on is a **self-contained first-party contributor**:

- **Backend** (`contributors/container-manager`): Nest module with its controllers, services, entities, repositories, settings and the add-on module definition. The rest of Decabill only knows the generic add-on module hooks (service tabs, jobs, metrics, settings, `getServiceSummary`).
- **Console** (`contributors/container-manager`): the `containerManagerContributorUi` module with the service tab, its NgRx store, HTTP service, types and the labels of its settings.

## Overview

| Aspect       | Detail                                                                        |
| ------------ | ----------------------------------------------------------------------------- |
| Catalog key  | `container-manager`                                                           |
| Module key   | `container-manager`                                                           |
| Type         | `module` (first-party contributor; also loadable via `DYNAMIC_ADDON_MODULES`) |
| Service tab  | `id: container-manager`, label `Containers`, `order: 100`                     |
| Provisioning | `provision` / `teardown` are no-ops (Docker already on integrated host)       |
| Pricing      | Registered with price `0`; configurable by the admin like any other add-on    |

The Containers add-on is an **integrated add-on**: Decabill keeps its catalog add-on in every tenant (registered on startup with price `0`; an existing catalog add-on of the module is adopted with its configuration). Integrated add-ons are always active and cannot be deleted; key, implementation type and module key are fixed. Name, description, prices, config defaults, compatibility, child add-ons and meters stay configurable. Being in the catalog does not offer it anywhere: attach it like any other add-on: in the plan's add-on lists (optionally mandatory) or as a child add-on of the integrated stack (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)). The [DNS add-on](./dns-manager.md) works the same way.

## The tab

| Area        | Content                                                                                                                                                                                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left column | **Docker resources**: one list grouped by type (Compose projects, Containers, Images, Volumes, Networks) with sticky group headers and counts; one search across all groups; refresh button                                                                                                                                                        |
| Details     | Opens when a resource is clicked. **Compose project**: running count, services, directory, compose files, and its containers, volumes and networks. **Container**: state, image, compose project and service, health, restarts, ports, usage, Monitoring, networks, volumes, logs. **Image / volume / network**: facts and the containers using it |
| Copy        | The details header starts with a copy button for the reference to use on the Docker CLI (container, project, volume or network name; first image tag)                                                                                                                                                                                              |
| Links       | Related resources open their own details (e.g. compose project → container, container → image or volume)                                                                                                                                                                                                                                           |

Compose projects come from the `com.docker.compose.*` labels Docker Compose sets on containers, volumes and networks; no compose plugin is needed on the host.

### Actions

| Resource               | Actions                                                      | Confirmation                               |
| ---------------------- | ------------------------------------------------------------ | ------------------------------------------ |
| Container              | Start (stopped), stop (running), restart                     | Stop and restart ask first                 |
| Image, volume, network | Remove when unused (button disabled while containers use it) | Always; removing a volume deletes its data |

Docker is never forced: it refuses resources still in use and its message is shown. Docker's own networks (`bridge`, `host`, `none`) cannot be removed. Every action writes an audit entry (`container_manager.<type>.<action>`) and publishes the webhook `addon.action_performed`.

### Docker on the host

Activating the add-on makes sure Docker runs on the host: in the background, Decabill waits for cloud-init to finish, then installs Docker and the compose plugin when they are missing (the same convenience script the integrated stacks use). Provisioning is not held up; a failed setup publishes `addon.collection_failed`. If the tab finds no Docker, it shows **Install Docker**, which starts the same setup and refreshes the list until Docker answers.

The list marks networks **Internal** (Docker `internal` networks and `none`) or **External**. Container logs are highlighted (timestamps, log levels, HTTP methods and status codes, IP addresses, quoted strings).

### Compose projects

| Action   | What happens                                                                                                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create   | **+** in the resource list: project name, compose file and optional `.env`. Files go to `/opt/compose/<name>`; Decabill validates them (`docker compose config`), optionally pulls images and runs `up -d` |
| Edit     | Pencil on the project: the files as they are on the host. Saving validates first (nothing changes on errors), then installs them and runs `up -d --remove-orphans`                                         |
| Redeploy | Re-applies the current files without changes (`up -d --force-recreate`)                                                                                                                                    |
| Remove   | `docker compose down --remove-orphans`; optionally also the project's volumes. Projects created here also lose their directory                                                                             |

Create, edit and redeploy can pull newer images first and recreate anonymous volumes (`--renew-anon-volumes`, their data is lost). Projects started from several compose files can be redeployed and removed but not edited. The last saved compose file and `.env` are also stored in Decabill, encrypted (AES-256-GCM); they never appear in webhooks or audit entries.

### Owned projects

Projects another add-on deploys through the Containers add-on's internal module API (`ContainerManagerModuleApi`: `deployOwned`, `redeployOwned`, `removeOwned`, `listOwned`; `listNetworks` lists the host's Docker networks with their owners) are **owned** by that add-on, for example the installations of the [Application Store](./application-store.md). The project row stores `owner_module` / `owner_ref`, and the owner stamps the labels `io.decabill.owner` / `io.decabill.owner-ref` on the project's services, volumes and networks.

- The tab lists owned projects, containers, volumes and networks with a lock and "Managed by …"; edit, redeploy and remove of the project, start / stop / restart of its containers and removing its volumes or networks are disabled. Logs, usage and details stay available.
- The API refuses such changes with `409` and `code: CONTAINER_MANAGER_OWNED_BY_MODULE` (the owner in `owner`). The check also runs on the host: actions on a container, volume or network carrying an owner label are refused before Docker is called.
- Composes saved here may not set the `io.decabill.owner` labels (`400`).
- A project created from a template in the store's advanced mode is a normal project; `origin` (`application-store:<app>@<version>`) records where it came from, for information only.
- The [Backups](./backups.md) add-on uses the inventory of this add-on to offer Compose projects and volumes in its backup plans. Restoring a project replaces its folder and volumes and starts it again; it stays a normal project here.

## REST API

Requires an **active** subscription add-on with `moduleKey: container-manager`, plus a reachable public IP and item SSH private key.

| Audience | Method | Path (`/subscriptions/{subscriptionId}/items/{itemId}/container-manager/…`)        | Scope                 |
| -------- | ------ | ---------------------------------------------------------------------------------- | --------------------- |
| Customer | GET    | `resources`                                                                        | `subscriptions:read`  |
| Customer | GET    | `containers`                                                                       | `subscriptions:read`  |
| Customer | GET    | `containers/{containerId}/stats-history?range=`                                    | `subscriptions:read`  |
| Customer | GET    | `containers/{containerId}/logs?tail=`                                              | `subscriptions:read`  |
| Customer | POST   | `containers/{containerId}/{start\|stop\|restart}`                                  | `subscriptions:write` |
| Customer | DELETE | `{images\|volumes\|networks}/{resourceId}`                                         | `subscriptions:write` |
| Customer | GET    | `compose/{name}` (compose file and `.env`)                                         | `subscriptions:write` |
| Customer | POST   | `compose` (create)                                                                 | `subscriptions:write` |
| Customer | PUT    | `compose/{name}` (update)                                                          | `subscriptions:write` |
| Customer | POST   | `compose/{name}/redeploy`                                                          | `subscriptions:write` |
| Customer | DELETE | `compose/{name}?volumes=`                                                          | `subscriptions:write` |
| Customer | POST   | `docker/install` (Docker setup in the background, 202)                             | `subscriptions:write` |
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/container-manager/…` | `subscriptions:admin` |

`GET resources` returns `composeProjects`, `containers` (with live usage, image id, compose project and service, health, restart count, networks, ports and mounts), `images` (tags, size, containers), `volumes` (driver, mount point, compose project, containers) and `networks` (driver, scope, subnets, gateways, compose project, containers), collected over SSH in one command. A host without Docker answers `GET resources` with `409` and `code: DOCKER_NOT_INSTALLED` (`installing` while a setup runs); a stopped Docker daemon answers `409` with `code: DOCKER_NOT_RUNNING` (never an empty list). Actions return `{ action, resourceType, resourceId, performedAt }`; Docker refusals answer `409` with Docker's message.

The item detail carries `addonSummaries['container-manager']` (`containerCount`, `healthyCount`, `lastCollectedAt`) from the last successful **worker** collection (`billing_container_stats_summaries`), through the generic `getServiceSummary` hook. Counts stay at `0` until the first collect-stats run.

## Periodic collection

Graph samples are **not** collected when the tab or stats-history endpoint is opened. A builtin contributor job `collect-stats` on the `container-manager` add-on module runs on the billing BullMQ worker:

| Piece                | Detail                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Dispatcher           | Repeatable `contributor-collect.coordinator` fans out per-tenant `contributor-collect.unit`                                                     |
| Coordinator interval | `BILLING_CONTRIBUTOR_COLLECT_INTERVAL` (default `30000`)                                                                                        |
| Disable              | `BILLING_CONTRIBUTOR_COLLECT_ENABLED=false`                                                                                                     |
| Job interval         | `BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL` (default `60000`, clamped 15s–24h)                                                                 |
| SSH concurrency      | `BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY` (default `3`)                                                                                   |
| Persistence          | `billing_container_stats_samples` (kept `BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS`, default `30`) and `billing_container_stats_summaries` |

The three settings are declared by the add-on module and appear under **Administration → Settings → Add-ons → Containers**.

Eligibility (fail closed): live subscription status, `provisioningStatus === active`, provider reference, literal public IPv4/IPv6, SSH key, and an **active** `container-manager` module add-on. Custom script hosts are included only when that add-on is on the subscription.

`GET .../stats-history` reads cached samples. Without `range` it returns the latest 60 samples; with `range=1h|24h|7d|30d` it returns averages (CPU, memory) and maxima (counters) in buckets of `max(60 s, window / 180)`. The container details poll it about every 30s and show it in a **Monitoring** panel with the same 1 hour / 24 hours / 7 days / 30 days selector as the Details tab (default 1 hour).

## SSH collection

On-demand REST calls run as `root` on port 22 using the provisioning SSH key and the item's cached public IP:

1. Wait until the host is reachable
2. Run Docker CLI: `docker ps`, `docker inspect` (containers, volumes, networks), `docker stats --no-stream`, `docker image ls`, `docker logs --timestamps --tail`; actions run `docker start|stop|restart <id>` and `docker image|volume|network rm <id>` (never `--force`)
3. Parse NDJSON / JSON / log text into DTOs; cap log payload size for the UI
4. On collection failure, return a generic client error and publish `addon.collection_failed`

The worker collect-stats path reuses the same `ps` + `stats --no-stream` parsing, writes samples, and publishes the same webhook on SSH failure. Script output and private keys are never included in webhook payloads or customer-facing messages.

## Node agent

When the service has a connected [node agent](./node-agent.md), every Containers command (listings, logs, compose files, actions, the Docker setup) runs through the agent's end-to-end encrypted connection instead of SSH; the server then needs no inbound SSH. Without a connected agent the commands use SSH as described above.

## Security

- Customer routes require subscription ownership; missing ownership returns 404 (no existence leak)
- Access requires the same live subscription statuses as service details and an active provisioned item
- Admin routes require ADMIN + `subscriptions:admin`; ownership is not required
- Customer routes return 403 while the service is [suspended](./service-details.md#suspension); admin routes stay available. The `collect-stats` job skips suspended services
- Endpoints 404 when the Containers add-on is not active on the subscription
- Ids are validated before any SSH call: container and network ids hex, image ids `sha256:<hex>` or hex, volume names `[a-zA-Z0-9][a-zA-Z0-9_.-]*`; listing commands only pass ids that Docker printed itself
- SSH targets must be literal IPv4/IPv6 from the server-info snapshot; private keys stay server-side

## Notifications

| Event                     | Channel            | When                                                                     |
| ------------------------- | ------------------ | ------------------------------------------------------------------------ |
| `addon.collection_failed` | Webhook (no email) | SSH/Docker collection failed for an item                                 |
| `addon.action_performed`  | Webhook (no email) | A container was started, stopped or restarted, or a resource was removed |

`addon.action_performed` carries `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `action`, `resourceType` and `resourceId`. See [Webhooks](./webhooks.md).

## Related

- [Addons](./addons.md)
- [Service details](./service-details.md)
- [Server provisioning](./server-provisioning.md)
