<!-- nav: Application Store -->

# Application Store

First-party Decabill add-on module that installs **ready-made applications** on a customer's servers: open source software such as WordPress, Nextcloud or PostgreSQL, runtimes and frameworks for own code, and Decabill and Agenstra themselves. Each application is a Docker Compose project with a manifest that tells Decabill which settings to ask for, which secrets to generate, which ports and hostnames to publish and which other applications it can use. The templates come from **signed Git repositories**; Decabill verifies them before anything is offered.

Customers open the **Application Store** and **Applications** areas from the dashboard's **Modules** tab; each service shows an **Applications** tab on the [service details](./service-details.md) page. Admins find the store, all installations and the **Template repositories** in the **Extensions** area of the sidebar.

The Application Store is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/application-store/backend`): a library of its own with controllers, services, entities, repositories, settings, jobs and one root file (`application-store.contributor.ts`) that declares everything it adds. Deployments go through the internal module API of the [Containers add-on](./container-manager.md#owned-projects), hostnames through the [DNS add-on](./dns-manager.md#owned-records) and firewall openings through the [Network add-on](./network-manager.md#internal-module-api).
- **Shared format library** (`libs/domains/decabill/shared/util-app-store`): manifest schema, value expressions, `.env` rendering, the policy lint and the compose renderer (browser safe, used by the billing manager and the console).
- **API** (`libs/domains/decabill/contributors/application-store/api`): the interface `ApplicationStoreApi` behind the token `APPLICATION_STORE_API`, which other add-ons use.
- **Console** (`libs/domains/decabill/contributors/application-store/console`): a library of its own with the root file `application-store.contributor-ui.ts`, the service tab, the store, the installations and repositories pages, the install wizard, setting labels and notifications. The advanced mode hands drafts to the console part of the Containers add-on (`CONTAINER_MANAGER_CONSOLE`); nothing outside the library knows the store.

## Overview

| Aspect           | Detail                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog key      | `application-store`                                                                                                                                                                               |
| Module key       | `application-store`                                                                                                                                                                               |
| Type             | `module` (first-party contributor), integrated add-on (always in the catalog, not deletable)                                                                                                      |
| Required modules | `container-manager` (installations are Containers compose projects) and `network-manager` (addresses of the server, firewall openings of public ports) (`requiredModules`)                        |
| Optional modules | `dns-manager` (hostnames of the DNS add-on) (`optionalModules`: never selected automatically, the store uses it when it is active)                                                                |
| Service tab      | `id: application-store`, label `Applications`, `order: 105`                                                                                                                                       |
| Navigation       | Customer: `application-store` (store), `applications` (own installations). Admin: `application-store` (catalog with policy findings), `applications` (all installations), `template-repositories` |
| Operating system | Ubuntu 22.04 and later, Debian 12 and later, Rocky Linux, AlmaLinux and CentOS Stream 9 and later (a template may narrow this with `compatibleOsImages`)                                          |
| Removal          | Refused while applications are installed (`APP_STORE_DEPENDENCY_IN_USE`); the shared ingress alone is removed with the add-on                                                                     |

## How it works

1. **Repositories.** The `sync-application-store` job fetches every enabled repository (shallow Git clone over SSH or https), verifies the signature of `index.yaml` with the configured public keys, checks every file against its sha256 in the index, parses each manifest and runs the policy lint. Versions that fail the lint are listed but cannot be installed. A failed fetch keeps serving the last verified index; an index older than the cached one is refused (rollback protection, takedowns stick). When the key that signed the cached index is removed from the trusted keys, the cached templates are dropped (installed applications keep running). A repository that keeps failing raises `app_repository.sync_failed` once, not on every refresh.
2. **Install.** The wizard asks for the application (cards with the applications' icons, searchable and filterable by category) and version, the service and a name (a free `adjective-noun` name is suggested; left out, the server generates one), the settings (the template's `.env` entries; generated secrets and advanced fields are folded away) and the access (hostnames, ports, dependencies, networks). The request is validated completely (values, ports, hostnames, dependencies, OS image) and the generated secrets are fixed; then the install is queued.
3. **Operation.** The `reconcile-application-store` job (and the request itself, right away) works through the queue, one operation per service at a time: host preparations, the shared ingress when HTTP is needed, host checks (port conflicts, addresses, networks), DNS records, the deployment as an owned Containers project (`/opt/compose/as-<name>`), firewall openings, and a wait for the containers. Updates run the template's update steps and restore the previous version when the deployment fails.
4. **Status.** The `collect-application-store` job checks the containers of every installation (`running`, `degraded`, `stopped`). One-time services of a template (`restart: "no"`, for example a setup step) count as done once they end with exit code 0. After a deployment the store waits up to five minutes for containers that are still starting; an application that needs longer shows **Needs attention** until the next status check finds it running.

### Shared ingress

Applications with HTTP endpoints are published over HTTPS through one **Traefik** installation per service (`ingress`, a system application of the repository with `role: ingress`). The store installs it before the first HTTP application. It listens on ports 80 and 443, redirects HTTP to HTTPS and obtains Let's Encrypt certificates (HTTP-01; the contact is the platform's `LETS_ENCRYPT_EMAIL`). Only containers of the store are routed. Servers whose ports 80 or 443 are taken (for example by an integrated stack's nginx) refuse the ingress with a clear error.

### Hostnames

Each HTTP endpoint uses one of:

- **The service's hostname** (`<hostname>.<zone>`): one application per service.
- **A random address**: a generated label like `calm-otter-7jrxg.<zone>` in the hostname zone of the platform, leased like service host names (`billing_reserved_hostnames`, owner `application-store`, so no service, other application or DNS subdomain gets it) with an A record to the server. The address is assigned when the application is installed, kept on changes and updates, and released with its record when the endpoint changes or the application is removed (also at subscription teardown). Needs a usable hostname zone and a public IPv4 address of the server; not available in advanced mode.
- **A domain of the DNS add-on**: a record name in a writable domain of the service: subdomains of platform zones and the customer's own zones alike (the wizard shows which, and whether an own zone is delegated yet). The store creates an owned A record (read-only in the DNS add-on) and removes it with the installation.
- **An own hostname**: the customer points its A record to the server; the certificate is issued once it resolves.

### Ports

Every port of a template is published as chosen: **private** (only the project network), **this server only** (`127.0.0.1`), **one address** of the server or **public**. The addresses come from the Network add-on (global addresses of the server's interfaces, Interconnect, private and public; container bridges excluded); a public address is only offered, and accepted, when the template also offers the port publicly. Addresses that are not on the server are refused: Docker cannot bind them. Host ports are checked against other installations and the server's listening sockets; 22, 80 and 443 are reserved. TCP and UDP are separate: an application can use the same number for both. A port range, for example for telephony, is one entry and keeps its numbers. Public ports get an owned firewall allow rule of the Network add-on for their protocol. Docker publishes ports itself (see [Security](#security)). A template can publish a range of consecutive ports as one entry (media ports of a phone system); a range keeps its numbers, and every firewall opening covers it with its protocol (TCP or UDP). A port another application or add-on of the server uses (for example a link of Interconnect) is refused before anything is installed. A port in use is only refused when both really overlap: a single address does not collide with listeners on other addresses (for example Ubuntu's resolver on `127.0.0.53`, port 53).

### Networks

Templates that allow it can also join existing Docker networks of the server (for example a network of the customer's own Containers project). The wizard lists the networks the Containers add-on reports; Docker's own networks (`bridge`, `host`, `none`), the shared ingress network and networks an add-on manages (for example other installations; dependencies have their own binding) are not offered, and the server refuses them. A network that does not exist cannot be joined: Docker Compose refuses external networks it cannot find. Addresses and networks an installation already uses are kept on changes even when they cannot be read at that moment (`GET .../application-store/host-options`).

### Dependencies

A template can use another application: bundled in its own compose file (for example Decabill's PostgreSQL) or an installed application of the same service (for example the PostgreSQL application). With an installed one, the bundled services and volumes are removed, the services join the other project's network and the values come from its outputs (`${dep.postgres.PASSWORD}`). An application others use cannot be removed.

### Resource limits

Templates suggest limits for memory, and where it makes sense for CPU and processes, for every service. The wizard shows them prefilled in **Resource limits**; an empty field means no limit. A warning appears when all memory limits on the server add up to more than it has.

Only what differs from the suggestions is stored. Own values are kept across updates, everything else follows the suggestions of the installed version. Applications that were installed before this feature have no limits and keep running without until some are set in their settings.

### Advanced mode

**Customize in Containers** renders the same choices as a **detached** compose project and opens the Containers add-on's new-project editor prefilled with the compose file and `.env` (generated secrets included). Once saved, it is a normal Containers project: the store does not manage or update it; the template it came from is shown for information (`origin`). DNS records are not created for detached projects.

### Read-only elsewhere

The store owns what it creates:

| Resource                                        | Where      | Marking                                                                                   |
| ----------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------- |
| Compose project                                 | Containers | `owner_module` / `owner_ref` and the labels `io.decabill.owner` / `io.decabill.owner-ref` |
| Containers, volumes and networks of the project | Containers | Owner labels, checked on the host before any change (`CONTAINER_MANAGER_OWNED_BY_MODULE`) |
| DNS records                                     | DNS        | `billing_dns_owned_records` (`DNS_RECORD_OWNED_BY_MODULE`)                                |
| Firewall rules                                  | Network    | Owned rules (`owner_module = application-store`)                                          |

Composes saved in the Containers add-on may not set the `io.decabill.owner` labels.

### Applications in swarms

An application whose template supports it can also be installed in a [swarm](./container-manager.md) of the Containers add-on. It becomes a stack of the swarm that only the store changes: Containers shows it read-only. Installing on a single server works as before, and an installation cannot be moved between a server and a swarm.

- **Add-on:** one server of the swarm with the Application Store is enough. If the last one is gone, the applications keep running and can be removed, but not installed or changed until a server has the add-on again.
- **Planned swarms:** an application can be installed before the swarm runs. It waits (status **Waiting**) and follows as soon as the swarm has started. A change, a new deployment or the removal takes the place of what is still waiting.
- **Web addresses:** one server of the swarm, the **entry server**, receives them. It needs the Application Store and a public IPv4 address. Its hostname, its domains of the DNS add-on and random addresses can be chosen. HTTPS comes from the shared ingress of that server. Beside it, every application with a web address has its own small gateway and its own network; the gateway passes requests on to the containers, on whichever server they run. Other servers of the swarm do not answer for these addresses, so they are down while the entry server is down.
- **Memory of the entry server:** plan about 20 to 40 MB for every application with a web address; its gateway never gets more than 128 MB. Applications without one need no gateway.
- **Another entry server:** DNS records, random addresses and routes move on their own. Addresses on the hostname of the server get the hostname of the new one, and your own domains have to be pointed to the new server by you. If a name cannot move, nothing is changed and the store names it. The former server is cleaned up, also later if it does not answer at the moment. An entry server that leaves the swarm is reported, never replaced on its own. So is one that is switched off or cannot be reached: after a few minutes its applications show **Needs attention** with the reason, and they continue on their own once it is back. Another entry server can be chosen in the meantime. Its store add-on cannot be removed while it has the role.
- **While nobody can manage the swarm** (its managers have no majority, or it is being recovered): the applications go on running where their servers run, but the store cannot look at them. They show **Needs attention** with that reason, and no message about a failed application is sent, because the swarm reports the problem itself. Once the swarm can be managed again, the store looks at them every few moments for about three minutes, and after that reports what really does not run.
- **Ports:** `private` (only inside the swarm) or `public` (on **every** server of the swarm). "This server only" and single addresses do not exist in a swarm; such ports are private there.
- **Data:** volumes are kept and protected like those of every [stack](./container-manager.md): pinned to one server, never started empty without a decision. While that server is down, the application waits for it. Open decisions are in the **Volumes** of the swarm. If a server that is off could not be searched for earlier data, the message names it: start it, or decide without it.
- **Other applications:** dependencies are bundled, or an installation in the **same** swarm. The network `swarm-shared` is the only one an application can join.
- **Updates:** commands of an update run in the running container, on whichever server that is. After an interruption, for example a restart of Decabill, an operation goes on where it stopped; a command that was running at that moment can run a second time. If the new version does not get running within 15 minutes, the version before is restored, and the installation says so. Changes the new version already made to its data are not undone.
- **Containers that end over and over:** many applications end with an error a few times until their database answers, so that alone is no failure. The store stops waiting when a service has ended with an error at least five times and has gone on like that for five minutes while everything else of the application runs. Two minutes are enough when everything else already ran before the change. An update then goes back to the version before, every other change shows **Needs attention** with the last message of Docker. As long as another service is still being downloaded or started, and for containers that Docker ends because of a failed health check, the 15 minutes apply.
- **Changing your mind:** while an operation only waits for its containers to get ready, you can already change the settings, remove the application or choose another entry server. An update continues with the new settings. While something is handed to Docker or a command of an update runs, the store asks you to wait.
- **Removal:** the data stays on its server, and an application installed under the same name goes on with it. Generated passwords are new then: reveal and note them before you remove the application, and enter them again. For another name the store asks whether to use the data. With **delete data** it is deleted too; if a server does not answer, the removal stops with the reason and can be repeated.

Requirements of a template on other add-ons count as follows: DNS on the entry server, Network and Interconnect on every server of the swarm.

## Template repositories

The default repository follows the settings (`BILLING_APP_STORE_REPOSITORY_URL`, `BILLING_APP_STORE_REPOSITORY_REF`, default `https://github.com/forepath/application-templates.git` on `main`). With `BILLING_APP_STORE_SSH_PRIVATE_KEY` set (environment only), Decabill clones over SSH first (`git@host:path`, GitHub's published host keys plus `BILLING_APP_STORE_SSH_KNOWN_HOSTS`) and falls back to https. The default repository is **trusted**: its templates may waive a few lint rules with a reason (for example the Docker socket of the Agenstra worker).

Admins add further repositories under **Administration → Template repositories** (URL, branch or tag, Ed25519 public keys). Added repositories are not trusted. A repository without a key is never fetched (`untrusted`).

**Public list.** `GET /contributor/addon/application-store/public-apps` lists apps without a sign-in, for example for the application page of a website. The official repository is listed by default. Other repositories, also a default repository with another URL, are not: switch them on or off per repository (**List the applications publicly**) and, if needed, pick the apps to show. The list has name, title, summary, categories, licence, homepage, upstream version and icon; system applications, deprecated apps and apps without an installable version are left out, and repository details are never shown. Each tenant has its own list.

### Signing

`index.yaml` lists every application, version and file with its sha256 and is signed with Ed25519 (`index.yaml.sig`, base64 over the raw bytes). Decabill trusts only the configured keys (setting `BILLING_APP_STORE_PUBLIC_KEYS` for the default repository, or the keys of the repository entry); keys inside the repository are never trusted by themselves. Decabill ships the public key of the official forepath templates as the default of that setting. The repository's CI builds and signs the index with a secret key.

### Template format

```
apps/<app>/app.yaml             title, summary, categories, licence (SPDX), homepage, source, role (app | ingress)
apps/<app>/icon.svg             optional icon (served as an image only)
apps/<app>/<version>/           manifest.yaml, compose.yaml, compose.swarm.yaml (optional), README.md, README.de.md
```

Every version has its own folder (template version, semver) next to the application's version (`appVersion`). The manifest declares:

- `env`: the `.env` entries with type (`string`, `password`, `text`, `integer`, `boolean`, `enum`, `email`, `url`, `hostname`), `default`, computed `value`, random `generate` (`alnum`, `hex`, `base64url`, `safe`), `secret`, `editable` (`always`, `advanced`, `never`), validation and `when` conditions
- `ports` (`count` publishes a range of up to 200 consecutive ports as one entry), `http`, `dependencies` (bundled services and `provides`), `outputs`
- `requires.modules` (`dns-manager`, `network-manager`, `interconnect`) and `requires.host` (`vm-max-map-count`, `gvisor`)
- `updates.from` (versions that may update to it) and `updates.steps` (commands before or after the deployment)
- `compatibleOsImages`, `resources`, `channel`, `deprecated`
- `targets` (`server`, `swarm`): where the version runs

Suggested limits are the standard `deploy.resources.limits` of the services in `compose.yaml`. Decabill versions without this feature apply them as fixed limits.

Values may reference `${env.KEY}`, `${install.project}`, `${service.fqdn}`, `${http.<name>.url}`, `${port.<name>.hostPort}`, `${host.<service>}`, `${dep.<name>.<KEY>}` and `${platform.acmeEmail}`; there are no functions and no code. Decabill writes the values into `.env` single-quoted (Docker Compose reads them literally) and adds ports, Traefik labels, owner labels, network aliases and networks to the compose tree itself, so a value can never inject structure.

#### Templates for swarms

`targets: [server, swarm]` in the manifest says where a version runs; without it, on single servers only. `compose.yaml` is always required. An optional `compose.swarm.yaml` (only with `swarm` in `targets`) replaces it in swarms and has the same service names for everything the manifest refers to. Decabill versions without this feature skip versions with `targets` and keep offering the one before. Never put `targets` into `index.yaml`: they refuse the whole repository then.

Templates are written as before. For swarms Decabill translates `restart` to a restart policy, `restart: "no"` to a job that runs once per deployment, short `tmpfs` and `shm_size` to tmpfs mounts and the `content` of configs to Docker configs, leaves out `depends_on`, and keeps `no-new-privileges` (Docker 25 or later). Not possible with `swarm` in `targets`: `network_mode`, `devices`, `runtime`, `pid`, `ipc`, other `security_opt`, host paths, the Docker socket, `requires.host`, `role: ingress`, every other service key Docker Swarm does not know, several replicas with a volume, and names such as `PATH` or `DOCKER_*` in `env`.

A template for swarms has to cope with services that start in **any order**: one that starts before its database, or before a one-time service has finished, waits or exits and is started again. Exiting with an error is fine for up to five minutes (see **Containers that end over and over**); an application that needs longer for its first start should wait inside the container. Services that share a volume run on one server.

### Policy check

A version is installable only when its compose file passes the lint: images with a version tag (digest pinning recommended), no `build`, `ports`, `container_name`, `extends`, `profiles`, `links`, `volumes_from` or `cgroup_parent`, no privileged containers, host namespaces, host devices, extra capabilities, host paths or Docker socket (trusted repositories may declare exceptions with a reason), no external or fixed-name networks and volumes, no file-based `configs` / `secrets`, no `io.decabill.*` or `traefik.*` labels, no service name, `hostname`, `domainname`, alias or `extra_hosts` name that begins with `as-` or `decabill-` (upper or lower case), only the log drivers `json-file`, `local`, `none` and `journald` (other drivers need a trusted repository), every `${VAR}` declared in the manifest and used only in `environment`, `command`, `entrypoint`, `healthcheck` or config `content` (Compose resolves variables before it applies a key, so every other key must be literal), and an OSI-approved licence (source-available licences such as SSPL, BUSL, Elastic License or the Sustainable Use License are refused).

## Official catalog

The official repository offers around 100 applications. The store's filter and the first step of the wizard narrow them by category; categories the console does not know (other repositories) are shown with their id.

| Area                        | Applications                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Websites, shops, learning   | WordPress, Joomla, Drupal, Ghost, MediaWiki, PrestaShop, Moodle, static website                                                                         |
| Files and knowledge         | Nextcloud, Paperless-ngx, BookStack, Wiki.js, HedgeDoc, Etherpad                                                                                        |
| Business and support        | Odoo Community, ERPNext, Dolibarr, EspoCRM, Kimai, InvoiceShelf, Zammad, Chatwoot, OpenProject, Redmine, Vikunja, Decabill                              |
| IT and security             | NetBox, Snipe-IT, GLPI, Passbolt, Vaultwarden, OpenBao, Keycloak                                                                                        |
| Monitoring                  | Uptime Kuma, Zabbix, Prometheus, Grafana, Healthchecks                                                                                                  |
| Marketing and statistics    | Matomo, Umami, Metabase, listmonk, Mautic                                                                                                               |
| Communication               | Matrix (Synapse and Element), ntfy                                                                                                                      |
| Media and personal          | Immich, Jellyfin, FreshRSS, Actual Budget, SearXNG                                                                                                      |
| Development and automation  | Forgejo, Gitea, Jenkins, Node-RED, code-server, Adminer, phpMyAdmin, Ollama, Agenstra                                                                   |
| Telephony, VPN and networks | MikoPBX, WireGuard Easy, Headscale, FRRouting, LibreNMS, Technitium DNS Server, AdGuard Home, Pi-hole                                                   |
| Data and messaging          | PostgreSQL, MariaDB, MySQL, CouchDB, ClickHouse, InfluxDB, Valkey, OpenSearch, Typesense, Qdrant, Garage, Kafka, RabbitMQ, NATS, Mosquitto              |
| Languages and frameworks    | Node.js, Next.js, Nuxt, NestJS, Angular, Vite, Python, Django, FastAPI, Flask, PHP, Laravel, Symfony, Java and Kotlin, Spring Boot, Ktor, Ruby on Rails |

Only software under an OSI-approved licence is listed. The README of each template says what the first start does, which data is kept and where, and which licence applies.

### Languages and frameworks

These templates run a customer's own code:

- **Source:** the https address of a Git repository (with an access token for a private one), or a runnable starter project when none is given.
- **Redeployment** fetches the newest state of the branch, installs the dependencies, builds and starts the project. The access token is only available to the one-time `source` service, never to the application.
- **What is kept:** code, dependencies, builds and uploads are in the `app` volume, the Git data in `repository`. Files changed on the server stay; when they conflict with the repository, the local state wins and the log of the `source` container says so.
- **Databases:** Django, Laravel, Symfony, Spring Boot and Ruby on Rails bring PostgreSQL or use an installed one.

The language version belongs to the template version; a new major version of a language comes as a new template version.

## Settings

The settings appear under **Administration → Settings → Add-ons → Application Store**.

| Setting                                           | Default                                                 | Meaning                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `BILLING_APP_STORE_REPOSITORY_URL`                | `https://github.com/forepath/application-templates.git` | Default template repository (https or SSH)                                                                  |
| `BILLING_APP_STORE_REPOSITORY_REF`                | `main`                                                  | Branch or tag of the default repository                                                                     |
| `BILLING_APP_STORE_PUBLIC_KEYS`                   | key of the official templates (`keys/official.pub`)     | Ed25519 public keys (PEM) of the default repository; replace it for your own templates, empty = not fetched |
| `BILLING_APP_STORE_REFRESH_MINUTES`               | `360`                                                   | Repository refresh (5 to 10080)                                                                             |
| `BILLING_APP_STORE_RECONCILE_INTERVAL`            | `30000`                                                 | Queue interval in ms when no request started an operation (restart required)                                |
| `BILLING_APP_STORE_COLLECT_INTERVAL`              | `300000`                                                | Installation status interval in ms (restart required)                                                       |
| `BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE` | `25`                                                    | Most applications on one service (the shared ingress included)                                              |
| `BILLING_APP_STORE_ALLOW_INSECURE_SOURCES`        | `false`                                                 | Development only: http and private-network repository URLs                                                  |

Environment only: `BILLING_APP_STORE_SSH_PRIVATE_KEY` (SSH key for clones, `\n` escapes allowed) and `BILLING_APP_STORE_SSH_KNOWN_HOSTS` (known_hosts lines of other SSH hosts).

## API, scopes and events

- Customer: `GET|POST /subscriptions/{subscriptionId}/items/{itemId}/application-store[/installations...]` and `GET /contributor/addon/application-store/{catalog,targets,installations}`; scopes `applications:read` (catalog, installations, status) and `applications:write` (install, change, update, redeploy, remove, reveal secrets, preview).
- Swarms: `GET /contributor/addon/application-store/swarm-targets` and `GET|POST|PUT /contributor/addon/application-store/swarms/{swarmId}[/web-entry|/installations...]`, for admins under `/admin/billing/...`, with the same scopes. Events carry `swarmId`; `subscriptionId` and `itemId` are null.
- Admin: the same service routes under `/admin/billing/...` and `/admin/billing/contributor/addon/application-store/{catalog,installations,repositories}`; scope `applications:admin`.
- Public: `GET /contributor/addon/application-store/public-apps` (30 requests per minute and client), only for repositories with the public list switched on.
- Webhooks (ids, names, versions and statuses only): `app_installation.installed`, `app_installation.updated`, `app_installation.uninstalled`, `app_installation.failed`, `app_installation.taken_down`, `app_repository.synced`, `app_repository.sync_failed`.
- In-app notifications for installations (customer) and failed repository syncs (staff); an email for failed operations (routing group **Service**), in swarms also one when applications that ran stop working, for example because a server is lost; the action center lists services with failing applications.
- Errors: `APP_STORE_INVALID_VALUES` (with `issues`), `APP_STORE_TEMPLATE_NOT_INSTALLABLE`, `APP_STORE_NAME_TAKEN`, `APP_STORE_INSTALLATION_BUSY`, `APP_STORE_DEPENDENCY_IN_USE`, `APP_STORE_UPDATE_NOT_ALLOWED`, `APP_STORE_CONFIRM_NAME`; in swarms also `APP_STORE_TARGET_UNSUPPORTED`, `APP_STORE_SWARM_STORE_MISSING`, `APP_STORE_SWARM_ENTRY_MISSING`, `APP_STORE_SWARM_ENTRY_INVALID`, `APP_STORE_SWARM_ENTRY_NAMES` and the errors of [stacks](./container-manager.md). An installation in a swarm has the reason of its status as `statusCode`.

## Data and secrets

Customer values, generated secrets, outputs and the rendered files are stored AES-256-GCM encrypted (`billing_app_store_installations`); the previous render is kept for the automatic rollback of failed updates. The console masks secrets until they are revealed (write scope). Webhooks, logs and the audit trail never carry values. Repository caches hold the verified index and files only; no credentials are stored.

## Security

- **Trust:** only repositories with configured Ed25519 keys are fetched; the index signature is verified before parsing and every file against its sha256; older indexes are refused. Keys inside a repository are never trusted by themselves. A compromised signing key of a trusted repository, or a malicious template of it, could still deploy containers with the rules that repository may waive (the shared ingress and the Agenstra worker mount the Docker socket).
- **Templates:** the policy lint refuses privileged containers, host namespaces, devices, extra capabilities, host paths, the Docker socket, unpinned images, file-based configs, reserved labels and networks, names of other applications (service, host name and alias), log drivers that send logs away from the server, commands with extra rights when a container starts or stops, undeclared variables, variables in keys the check must read literally and source-available licences; only trusted repositories may waive a few rules, each with a reason. Values are written single-quoted into `.env`; structure is only added to the parsed compose tree. Template `pattern` checks run with a time limit on the server, so a pattern with catastrophic backtracking only fails the value.
- **What is already there:** a name is only used when it is free. If the server already has a Compose project `as-<name>` the store did not deploy, a volume of that project or a folder `/opt/compose/as-<name>` with other files in it, or if a swarm already has a stack of that name, the installation is refused and nothing is changed. Removing the refused installation, also with **delete data**, leaves all of it alone. The store only removes what carries the labels of that one installation. Volumes you restore by hand for an application that is not installed count as foreign as well: install the application first, then restore them.
- **Left over projects:** if the project `as-<name>` belongs to an installation that no longer exists on this server, the message says so. Remove the project in **Containers** first, or choose another name. The shared Traefik is the exception: the store replaces one that is left over by itself, keeps its certificates and reconnects the containers in its network. Web addresses do not answer for a few seconds.
- **The folder of an application:** `/opt/compose/as-<name>` belongs to the application and is deleted with it, including files you put there.
- **Failed attempts of older releases:** up to version 6.3.0, creating a project that failed could leave the folder `/opt/compose/<name>` behind. Creating it again is then refused because the folder is not empty. Move or delete the folder on the server, or choose another name.
- **Services of somebody else:** if containers or services that do not belong to the application run under its project or stack, it is neither changed nor removed. The message says so. Remove them on the server or in the swarm; in a swarm, a removal then continues by itself.
- **Images:** Applications run from container images of their distributors. The distributor of each image is responsible for its content and security; the policy check looks at the template, not at the software inside the images. The store and the install wizard show this notice.
- **Ports:** ports are private by default; 22, 80 and 443 are reserved for SSH and the ingress. Docker publishes **public** ports itself (iptables), independent of the host firewall rules of the Network add-on: prefer "this server only" or one private address for databases and keep provider firewalls as an outer layer.
- **Swarms:** every application with a web address has its own gateway and its own overlay network, so applications cannot reach each other or answer for each other there. A gateway has no Docker socket, no published port, no API and no extra rights, its file system is read-only, and its memory is limited. It answers only for the hostnames of its application and only to the shared ingress of the entry server; everything else gets a 404. Applications see the address the ingress reports for a visitor, and what a visitor claims about it is discarded. Names of networks that start with `decabill-` are reserved: neither templates nor your own stacks can create or join them.
- **Fetching:** shallow clones without submodules, hooks, symlinks or local transports, pinned SSH host keys, size limits, https or SSH only (http and private addresses only with `BILLING_APP_STORE_ALLOW_INSECURE_SOURCES` in development). Repository hostnames are checked for public addresses before `git` runs; `git` resolves them again.
- **Secrets:** encrypted at rest, masked in the console until revealed (write scope), never in webhooks, logs or the audit trail.
- **Recommendations:** keep the signing key in CI secrets only and rotate it on suspicion; add third-party repositories only after review (they are never trusted); monitor `app_installation.failed` and `app_repository.sync_failed`.

## Relation to the integrated stacks

The integrated cloud-init stacks (Decabill, Agenstra controller and manager) stay as they are. The official repository offers the same software as store applications (`decabill`, `agenstra-controller`, `agenstra-manager`), with generated database passwords, password-protected Valkey and the APIs behind the shared ingress instead of published ports.
