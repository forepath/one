<!-- nav: Containers -->

# Containers

First-party Decabill add-on module that shows every Docker resource of a service's host (compose projects, containers, images, volumes, networks) on the [service details](./service-details.md) page, with usage history, logs and basic actions.

The Containers add-on is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/container-manager/backend`): a library of its own with controllers, services, entities, repositories, settings, jobs and one root file (`container-manager.contributor.ts`) that declares everything it adds. The rest of Decabill only knows the generic add-on module hooks (service tabs, jobs, metrics, settings, `getServiceSummary`).
- **API** (`libs/domains/decabill/contributors/container-manager/api`): the interfaces and types that other add-ons use.
- **Console** (`libs/domains/decabill/contributors/container-manager/console`): a library of its own with the root file `container-manager.contributor-ui.ts`, the service tab, the pages of the swarms, its NgRx store, HTTP services, types and texts. Other add-ons use it through `CONTAINER_MANAGER_CONSOLE` and `SWARM_VOLUMES_DIALOG` of the API part.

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

| Action   | What happens                                                                                                                                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create   | **+** in the resource list: project name, compose file and optional `.env`. Files go to `/opt/compose/<name>`; Decabill validates them (`docker compose config`), optionally pulls images and runs `up -d`. Refused when the name is in use or the folder already has files in it |
| Edit     | Pencil on the project: the files as they are on the host. Saving validates first (nothing changes on errors), then installs them and runs `up -d --remove-orphans`                                                                                                                |
| Redeploy | Re-applies the current files without changes (`up -d --force-recreate`)                                                                                                                                                                                                           |
| Remove   | `docker compose down --remove-orphans`; optionally also the project's volumes. Projects created here also lose their directory `/opt/compose/<name>`, any other folder stays. A project that was already removed on the server is only forgotten                                  |

Create, edit and redeploy can pull newer images first and recreate anonymous volumes (`--renew-anon-volumes`, their data is lost). Projects started from several compose files can be redeployed and removed but not edited. The last saved compose file and `.env` are also stored in Decabill, encrypted (AES-256-GCM); they never appear in webhooks or audit entries.

#### Left over from an add-on

Projects of other add-ons, such as applications, are read-only here. When the application a project was deployed for is no longer installed on this server, nobody manages the project any more, for example after a backup was restored to another service. Decabill then marks it as left over, and you can remove it like any other project. It is never removed by itself, because it may be running with restored data. Without its volumes, the folder stays as well: its `.env` may hold the passwords of the data, so note them before you install the application again.

Decabill only calls a project left over when all of its containers name an installation that this server does not have. If one container says something else, or the add-on cannot be asked, the project stays read-only.

### Resource limits

CPU, memory and process limits keep one container from taking the whole server. The tab shows them next to the current usage, and above the containers what the memory limits of all running containers add up to. When they add up to more than the server has, a warning is shown.

| Where                 | What happens                                                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Single container      | Changed at once with `docker update`, without a restart                                                                                                  |
| Compose project       | Written per service to the standard `deploy.resources.limits` of the compose file (comments stay), then deployed; changed services are recreated briefly |
| Stack of a swarm      | The same, then the stack is deployed again                                                                                                               |
| Owned project         | Read-only here; applications of the store have their limits in the store's settings                                                                      |
| Limit from a variable | Shown, but changed in the compose file                                                                                                                   |

An empty field means no limit. `docker update` cannot take a limit away again, so "no limit" on a running single container sets everything the server has; it is shown as no limit.

### Owned projects

Projects another add-on deploys through the Containers add-on's internal module API (`CONTAINER_MANAGER_API` from `@decabill/container-manager-api`: `projects.deployOwned`, `removeOwned`, `listOwned`; `hosts.getOverview` lists the host's Docker networks with their owners) are **owned** by that add-on, for example the installations of the [Application Store](./application-store.md). The project row stores `owner_module` / `owner_ref`, and the owner stamps the labels `io.decabill.owner` / `io.decabill.owner-ref` on the project's services, volumes and networks.

- The tab lists owned projects, containers, volumes and networks with a lock and "Managed by …"; edit, redeploy and remove of the project, start / stop / restart of its containers and removing its volumes or networks are disabled. Logs, usage and details stay available.
- The API refuses such changes with `409` and `code: CONTAINER_MANAGER_OWNED_BY_MODULE` (the owner in `owner`). The check also runs on the host: actions on a container, volume or network carrying an owner label are refused before Docker is called.
- Composes saved here may not set the `io.decabill.owner` labels (`400`).
- Network names that start with `decabill-` are reserved in stacks of a swarm, and names that start with `decabill-swarm-` in compose projects of a server: neither can create or join them (`400`).
- Compose files may have up to 128 KiB, 200 services and 1,000 entries per list; `.env` files up to 64 KiB. This also applies to files read from the server. Files that repeat too much through YAML references (anchors and aliases), or take longer than a second to read, are refused as too complex.
- A project created from a template in the store's advanced mode is a normal project; `origin` (`application-store:<app>@<version>`) records where it came from, for information only.
- The [Backups](./backups.md) add-on uses the inventory of this add-on to offer Compose projects and volumes in its backup plans. Restoring a project replaces its folder and volumes and starts it again; it stays a normal project here. For stacks see [Servers in a Docker swarm](./backups.md#servers-in-a-docker-swarm).

## Swarms

A swarm spreads the containers of its stacks over several servers of a customer. Swarms need the [Interconnect](./interconnect.md) add-on as well: the servers talk to each other over one Interconnect network. The page **Swarms** (dashboard, tab **Modules**; administrators find it under **Administration → Extensions** with every customer's swarms) appears as soon as a plan offers both add-ons or the customer has them.

### Define first, start later

A swarm can be defined before there is a server for it: name, network, planned servers with their roles, and stacks. While it is **planned**, nothing changes on any server. It starts on its own once two assigned servers are ready and one of them is a manager; prepared stacks are deployed afterwards. A server is ready when the service is active, the Containers and Interconnect add-ons run and it is a member of the network. If it is not a member yet, Decabill adds it. Until then the server waits and shows what is missing.

The network of a swarm is fixed. A server can be in one swarm only, all servers belong to the same customer, and external devices or servers of peered networks cannot join.

### The page

| Tab          | Content                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Servers**  | Role, availability, containers and state of every server; add servers, change the role, drain, let take containers again, leave, remove without the server                      |
| **Stacks**   | Compose files deployed to the swarm, in the same editor as compose projects; edit, limits, deploy again, remove. Options that swarms ignore are listed as notes                 |
| **Services** | What runs: containers per service, image, ports; a click shows on which servers. Scale, restart and logs. Deploying a stack again sets the number from its compose file         |
| **Volumes**  | Local data of the stacks: its server, its state and what it waits for. Decide what a volume starts with, or move it (see [Services with local data](#services-with-local-data)) |
| **History**  | Every change with its result and who made it                                                                                                                                    |

**Dissolve** removes all stacks and lets every server leave. Volumes stay on the servers.

The service tab has a **Swarm** group with the same operations for one server: create a swarm with it as first manager, join one, or see its role and state, change the role, drain and leave. Containers of a swarm are listed there with their service; they are started, stopped and limited through the swarm, not on the server.

### Services with local data

A service with local data only ever starts where its data is. When its server is down, drained, replaced or has left, the service stays stopped with a reason instead of starting empty on another server.

Local data are named volumes with the local driver, writable folders of the server and volumes an image declares with `VOLUME`. Volumes on NFS, CIFS, Ceph or GlusterFS count as shared storage, `tmpfs`, configs, secrets and system paths such as `docker.sock` as no data. Anything unknown is treated as local.

What Decabill does for such a service, on every deployment and without a way to switch it off:

- **Pin**: every volume belongs to one server. Decabill suggests one that fits your placement rules, and you can choose another before the stack is saved. A service whose volumes are used together gets one server for all of them. A rule that excludes the server is refused. The pins are added to the deployed copy only; your compose file stays as you wrote it. The stack shows where each volume is and why.
- **One container only**: more than one replica is refused, and during an update the old container stops before the new one starts, also when the file says `start-first`. Without a value of your own the service gets two minutes to stop; shorter values than 30 seconds are pointed out.
- **Volumes of images**: Docker gives them a new, empty volume with every start. Decabill reads the image on every deployment and gives them a name and a server. When a new version of an image adds one, or a service from before is taken over, the data of the running container is looked for first and offered. So that Docker does not delete such a volume together with its container, Decabill keeps it with a stopped container named `decabill-keep-<volume>`. It is removed once the data was copied and checked, and stays when you start empty. Until then, do not run `docker container prune` followed by `docker volume prune` on this server: together they delete the data. For a copy without changes in between, scale the service to 0 first.
- **Global services** keep separate data on every server. This has to be confirmed.
- **Lock on the server**: the data is in `/var/lib/decabill/volumes/<id>`. A small program there (`decabill-swarm-volumes.service`) opens a volume only after a check. When the folder is gone or was emptied, Docker cannot start the service, also while Decabill is not reachable. New volumes still start with the files of the image.

**Pinning means downtime**: while the server is down, the service is down. High availability needs a database that replicates its data (one service per server, each with a volume of its own) or shared storage.

#### The tab Volumes

| State                    | What it means, and what to do                                                                                                                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Waits for its server** | The server is down, drained or not in the swarm. The service starts on its own when it is back. A restore keeps it stopped as well                                                                                                      |
| **Needs a decision**     | Data of an earlier volume was found or kept, also under another name, or a server could not be searched for it. Take it over (it is copied, the original stays) or start empty                                                          |
| **Data is missing**      | The folder is gone or was emptied. Restore it from [Backups](./backups.md); the service then starts on its own. Or confirm the empty start                                                                                              |
| **Data is outdated**     | The data is older than what was there before, for example after a restored snapshot of the server. Restore a newer backup, or confirm the older data                                                                                    |
| **Failed**               | The reason is shown, for example a path that does not exist on the server, another Docker volume or a stack deployed by hand with the same name (Decabill neither changes nor removes that stack), or earlier data that is still in use |

**Take over data that is still in use**: nothing is copied while a container uses the data, for example the one of a stack you deployed by hand. Stop the old service first (scale it to 0), then choose the data again.

A stack whose volume waits, is missing, outdated or being moved is shown as **Waits for its data** with the reason, also when it was deployed before.

**An intended empty start** always needs a confirmation: **Choose data → Start empty** in the menu of the volume. If the servers were not searched for earlier data by then, that happens first, and data that is found asks again.

Servers that do not answer cannot be searched. Decabill names them in the question, in the details of the volume and in the stack: they may have data too, also newer data. If you decide anyway, your answer covers exactly these servers. One that is back before the first start is searched after all, and its data asks again. After the first start, data that turns up there is not offered any more; it stays on the server.

The answer only counts for what was shown: if the volume waits for something else by then, nothing happens and Decabill shows the current state. The details of a volume show when it was last restored and how old that backup is.

When a volume, a service or a stack gets another name, its data stays. Decabill asks whether the new volume continues with it. Kept data the volume cannot continue with, for example because it is a folder of the server now, is named as well, and the empty start needs your confirmation. One case is not recognised: you remove a stack and create it again with another name for the stack and for the volume. Nothing connects the two then, and the new volume starts empty. The old data stays in the list.

**Containers stop first**: when a volume goes to another service or stack, the new container starts only after the last one that uses the data has stopped. Until then the stack waits and says so. After 5 minutes Decabill reports it and keeps waiting; it never goes on by itself. Stop the container on the server if it does not end. The same applies when a stack is removed and created again right after. Two stacks that swap their volumes in one go wait for each other: remove one of them first. If a service loses a volume to another one of the same stack and needs more than 180 seconds to stop, the deployment ends as failed and the services stay stopped, with their data in place: redeploy the stack.

**A service that gave up**: with `max_attempts` in the compose file, Swarm stops trying after that many failures, also when the service only waited for its data. The stack names such services, although their volume is ready. Redeploy the stack to start them.

Draining a server, letting it leave, removing it, dissolving the swarm and some role changes stop services with local data. Decabill lists them and asks first; the API answers `409` with `CONTAINER_SWARM_LOCAL_DATA`, the list and a value for `confirm`. That value stands for exactly this change and this list: for another change, or when others are affected by then, the question comes again.

#### Move local data to another server

No data is transferred between servers. The way goes through [Backups](./backups.md#move-a-swarm-service-to-another-server): scale the services to 0, create a backup, restore it as a volume on the new server, then use **Move to another server** in the tab **Volumes**. Volumes that belong together move together. A move is refused while the data was not restored on the new server. Before it starts, Decabill shows when the data was restored and how old the backup is, and asks for a confirmation. If the backup does not say how old it is, only the time of the restore is shown.

When the old server does not answer, switch it off first and confirm that. Switching it off stops everything else on it as well; Decabill does not do it for you. When it comes back, its container is stopped at once. Its volume stays there, is marked as outdated and never starts again. This also works while an earlier decision about the volume waits for that server: the move replaces it.

**Cancel move** in the row menu ends a move that has not finished, for example because the new server is gone. The data stays on the old server and the services start there again. Once the data on the old server is locked, this is not possible any more: choose another server instead.

What was restored on the new server stays there, whether the move is cancelled or goes to another server instead. It is locked, listed as an outdated copy of the volume, and **Delete data** removes it. For another try, restore the volume there again. Two copies are not listed: one left by a move that was cancelled before this version, and one that was restored on a server without starting a move. Delete their folder on the server yourself, after checking that **Volumes** does not name this server for the volume: `/var/lib/decabill/volumes/<id>`, the folder is in the details of the volume.

#### Limits of the protection

- Data that is deleted or damaged only partly is not noticed. A volume counts as filled as soon as anything is in it.
- An application that empties its own folder needs a confirmation for its next start.
- The server checks about every 2 seconds. A folder that is deleted or emptied within this time before a container starts, or while the container that uses it runs, is noticed only afterwards. The same applies when a second service joins a volume that is in use.
- A server that comes back with an older snapshot does not know this itself. Decabill compares the data when it looks at the server again, usually within one to two minutes, and stops the service. In this time, or longer while Decabill is not reachable, the service can run with the old data.
- A service whose server is down keeps its stack waiting: changes to other services of the stack, also those without local data, are deployed once the server is back.
- Images without a digest are read on a manager. If a server has another version of the image under the same tag, a `VOLUME` only that version has is noticed later.
- Whoever has root access to a server can remove the lock. Another Docker volume created by hand under the name of a volume of Decabill is only noticed when the service starts on it; it is then stopped at once.
- Volumes of other drivers are pinned, but Decabill cannot check their data.
- Services that were deployed by hand are not protected. The tab **Services** names them.
- Earlier data is only looked for on servers that are in the swarm.
- One swarm can use 200 volumes at the same time and keep 1,000 in total. An image may declare up to 50.

#### Delete kept volumes

Volumes nobody uses any more are kept and listed without services. **Delete data** in the row menu deletes them for good, on every server that has a copy. Before that, a dialog names the volume, its servers and when it was last used. Of a volume in use, only the outdated data left on its old servers can be deleted, and only while the server with the data in use answers and has it: otherwise it may be the last copy.

- Nothing is deleted while a stack, a service or a container uses the data, also a stopped container started by hand and one that mounts the folder of the volume by its path, or while it is moved, copied or restored. The same applies while any backup or restore runs on the server.
- A container that mounts a folder above it, for example `/` for monitoring, does not block the deletion and loses these files. The same applies to a container that reaches the data over a mount made by hand on the server (`mount --bind` or an overlay volume).
- When a server does not answer, the entry stays and nothing is reported as deleted. Only for a volume that never started, the entry goes anyway, also when the server is suspended; an unfinished copy can then stay in the folder on that server, and the dialog names both. If the connection ends during the deletion, Decabill says that the data may be gone; the state of the volume shows it afterwards. If the service of the server is suspended, only an administrator can delete. If the server itself was deleted after its service ended, its data is gone with it: the dialog says so, and only the entry goes.
- Only Decabill's own folder is deleted. Your own folders and volumes of other drivers stay; only the entry goes. The original of data that was taken over also stays on the server.
- A very large folder is deleted in the background. The entry says so and disappears by itself when everything is gone. If the server does not answer meanwhile, this goes on when it is back.
- Docker can still list the empty volume until the ended containers of the service are gone.

Delete the data before you dissolve a swarm: its entries go with it, and the data stays on the servers in `/var/lib/decabill/volumes`.

### Managers

Managers control the swarm. One, three or five are recommended; an even number tolerates no more failures than one less. Decabill warns when one more failure would cost the majority. The last manager cannot leave while other servers remain. A swarm may shrink to one server.

A manager that becomes a worker shows **still a manager** until Docker has taken its vote and the server has stopped its manager, usually within ten seconds. Do not switch the server off before that. If it fails in this moment anyway, Decabill keeps it as a manager until it is back and then repeats the change. Managers change one after the other, and Decabill refuses a change that would leave the others without a majority, for example while one of them is down.

### Recover a swarm

When no manager answers or the managers have lost their majority, the swarm is **Unreachable**. The page says which of the two it is. Containers keep running, but nothing can be changed, and containers that fail are not started on another server.

1. **Start the missing managers** if you can. As soon as a majority answers, the swarm goes on without losing anything.
2. If they are lost for good, choose **Recover swarm**. Decabill asks all servers and offers the managers that still answer. It is refused while the managers have a majority or enough of them answer, and Decabill never does it by itself.

What a recovery means:

- The chosen manager becomes the only one (`docker swarm init --force-new-cluster`). Changes it did not get before the others were lost can be missing. Decabill deploys all stacks again as they are saved, so a number of containers changed with **Scale** returns to the value of the file.
- Docker on the chosen server restarts once, and with it all its containers, also those outside the swarm. They are off for some seconds up to about a minute and are then started again, whatever their restart policy is; only containers started with `--rm` are gone. Without this restart, the other servers could not reach what kept running on this one, such as web gateways and published ports. Containers on other servers that stayed on keep running. Volumes, secrets, networks and the placement of local data stay. A service whose data is on a lost server waits for that server and never starts empty.
- The managers that did not answer join again once they are back. Docker makes them give up their old state by itself; if that does not happen within about half a minute, Decabill lets them leave the swarm and join again. Until they have reached the recovered swarm, several of them together can go on as a swarm of their own. So make sure that they are off and not only cut off from the network. **Remove without the server** is not offered for them: the recovered swarm would refuse them, and they would not notice. Only for a server that was deleted or installed anew, choose **Remove former manager** and confirm.
- If the chosen server fails during the recovery, Decabill goes on when it is back, or you choose another manager. After about ten minutes, Decabill ends the recovery, and you can start it again. It also ends as soon as the other managers have a majority again; the chosen server then joins them again.
- The recovery usually takes one to two minutes. It ends once the servers that answer have found the new swarm; Decabill waits for that for up to a minute and a half. After that the swarm works. As long as a manager from before is missing, the page says so.
- Afterwards, make other servers managers again until you have three.

### Leaving and failures

A leaving server is drained first, so its containers move, and then taken out of the swarm. Cancelling a service does the same before the server is deleted. A server that never comes back can be removed without its help; it then keeps its part of the swarm. Join tokens are read only while a server joins, never stored or logged, and replaced after a server was removed.

### What to know

- Published ports are reachable on **every** server of the swarm (routing mesh), and Docker opens them past the server's own firewall. The stacks of a swarm can publish 500 ports together at most.
- This applies to IPv4. The network Docker uses for published ports has no IPv6: connections to a public IPv6 address are accepted by a program on the server instead, so the firewall of the server applies to them. Allow the port there if it is needed over IPv6, or publish only IPv4 addresses in the DNS.
- [IDS / IPS](./network-manager.md#ids-ips) blocks an address per server: blocked on one server, it still reaches a published port over the others.
- Every swarm has the network `swarm-shared`. Stacks reach each other over it when their compose file uses it as an external network.
- Variables in the `.env` file of a stack cannot start with `_dcb_` or `_DCB_`; Decabill uses these names itself.
- Applications of the [Application Store](./application-store.md#applications-in-swarms) can run in a swarm. Their stacks are read-only here; their volumes are shown and decided here like all others.
- A swarm that was set up on a server outside of Decabill is recognised and never touched. Such a server cannot join.
- Swarms do not work with Docker's nftables firewall backend or with live restore; such servers wait with that reason.

### On the servers

- The swarm uses the servers' Interconnect addresses. Ports 2377/tcp, 7946/tcp+udp and 4789/udp are claimed at the Network add-on and opened between the swarm's servers; when the network denies traffic by default, its policy shows them as locked entries. For everybody else, including peered networks and other networks of the same server, these ports are closed; 4789/udp is also dropped on all interfaces outside Interconnect. A server joins only after its Interconnect rules for these ports are active; until then it shows that it is waiting for them.
- Every swarm gets a free `/16` for its networks, checked against the Interconnect pool, announced subnets, Docker networks and routes of its servers. `docker_gwbridge` and the overlay networks get an MTU that fits the Interconnect link.
- The job `reconcile-swarms` continues interrupted steps after a restart and compares the swarm with what is defined.
- While a server is in a swarm, its Containers and Interconnect add-ons cannot be removed (409) and it cannot leave the network (409 `INTERCONNECT_IN_USE`).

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
| Customer | GET    | `swarm` (swarm of this server)                                                     | `subscriptions:read`  |
| Customer | PUT    | `containers/{containerId}/limits`                                                  | `subscriptions:write` |
| Customer | GET    | `compose/{name}/limits`                                                            | `subscriptions:read`  |
| Customer | PUT    | `compose/{name}/limits`                                                            | `subscriptions:write` |
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/container-manager/…` | `subscriptions:admin` |

Swarms have their own routes under `/contributor/addon/container-manager/swarms` (administrators: `/admin/billing/contributor/addon/container-manager/swarms`, with `userId` as filter):

| Method           | Path                                                       | Scope                                              |
| ---------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| GET, POST        | `/`                                                        | `subscriptions:read`, `subscriptions:write`        |
| GET              | `/options` (networks and servers to choose from)           | `subscriptions:read`                               |
| GET, PATCH       | `/{swarmId}`                                               | `subscriptions:read`, `subscriptions:write`        |
| DELETE           | `/{swarmId}?force=&confirm=` (dissolve, 202)               | `subscriptions:write`                              |
| POST             | `/{swarmId}/retry`                                         | `subscriptions:write`                              |
| GET, POST        | `/{swarmId}/recovery` (check, start with one manager)      | `subscriptions:read`, `subscriptions:write`        |
| GET              | `/{swarmId}/history`                                       | `subscriptions:read`                               |
| POST             | `/{swarmId}/nodes`                                         | `subscriptions:write`                              |
| PATCH, DELETE    | `/{swarmId}/nodes/{nodeId}` (`?force=&confirm=`)           | `subscriptions:write`                              |
| POST             | `/{swarmId}/stacks`                                        | `subscriptions:write`                              |
| POST             | `/{swarmId}/stacks/preview` (local data, nothing is saved) | `subscriptions:write`                              |
| GET, PUT, DELETE | `/{swarmId}/stacks/{stackId}`                              | `subscriptions:write` (the files can hold secrets) |
| PUT              | `/{swarmId}/stacks/{stackId}/limits`                       | `subscriptions:write`                              |
| POST             | `/{swarmId}/stacks/{stackId}/redeploy`                     | `subscriptions:write`                              |
| GET              | `/{swarmId}/volumes`                                       | `subscriptions:read`                               |
| POST             | `/{swarmId}/volumes/{volumeId}/decision`, `…/move`         | `subscriptions:write`                              |
| DELETE           | `/{swarmId}/volumes/{volumeId}`                            | `subscriptions:write`                              |
| GET              | `/{swarmId}/services`                                      | `subscriptions:read`                               |
| POST             | `/{swarmId}/services/{serviceId}/scale`, `…/restart`       | `subscriptions:write`                              |
| GET              | `/{swarmId}/services/{serviceId}/logs?tail=`               | `subscriptions:read`                               |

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

Servers that do not answer do not hold up the others: the jobs of Containers and of the Application Store work on up to eight servers or swarms at a time (this job on the number set above), one after the other on the same server. A server that did not answer is asked again by jobs after one, two and then every five minutes, or as soon as its swarm sees it again. What you request yourself always asks the server.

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

| Event                     | Channel                      | When                                                                                                                                                                                                                |
| ------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addon.collection_failed` | Webhook (no email)           | SSH/Docker collection failed for an item                                                                                                                                                                            |
| `addon.action_performed`  | Webhook (no email)           | A container was started, stopped or restarted, a resource was removed, limits were changed, or a swarm, its servers, stacks or services changed                                                                     |
| `addon.notice`            | Notification center, webhook | A swarm started, has a problem with a server or a stack, is unreachable, was recovered or is close to losing its majority, a service waits for its server or its data is missing or outdated, and when that is over |

`addon.action_performed` carries `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `action`, `resourceType` and `resourceId`. See [Webhooks](./webhooks.md).

## Related

- [Addons](./addons.md)
- [Service details](./service-details.md)
- [Interconnect](./interconnect.md)
- [Server provisioning](./server-provisioning.md)
