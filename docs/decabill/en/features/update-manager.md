<!-- nav: Updates -->

# Updates

First-party Decabill add-on module that manages the system updates of a service's host on the [service details](./service-details.md) page: pending and security updates of every detected package manager (apt, dnf, snap, Flatpak, Homebrew), upgrades, package installs and removals, held packages, automatic updates and reboots.

The Updates add-on is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/update-manager/backend`): a library of its own with controllers, services, entities, repositories, settings, collect jobs and one root file (`update-manager.contributor.ts`) that declares everything it adds. The rest of Decabill only knows the generic add-on module hooks (service tabs, jobs, settings, `getServiceSummary`).
- **Console** (`libs/domains/decabill/contributors/update-manager/console`): a library of its own with the root file `update-manager.contributor-ui.ts`, the service tab, its NgRx store, HTTP service, types and the labels of its settings.

## Overview

| Aspect        | Detail                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Catalog key   | `update-manager`                                                                                         |
| Module key    | `update-manager`                                                                                         |
| Type          | `module` (first-party contributor)                                                                       |
| Service tab   | `id: update-manager`, label `Updates`, `order: 130`                                                      |
| Compatibility | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (the built-in provisioning set) |
| Activation    | Installs the tooling in the background (see [Tooling](#tooling))                                         |
| Deactivation  | Leaves the server as it is, like the Containers add-on (optional removal, see [Tooling](#tooling))       |
| Pricing       | Registered with price `0`; configurable by the admin like any other add-on                               |

The Updates add-on is an **integrated add-on**: Decabill keeps its catalog add-on in every tenant (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)). It is always active and cannot be deleted; key, implementation type and module key are fixed. Admins attach it to plans like any other add-on.

### Config fields (catalog defaults)

| Key                                 | Default    | Meaning                                                                                     |
| ----------------------------------- | ---------- | ------------------------------------------------------------------------------------------- |
| `UPDATES_DEFAULT_AUTOMATIC`         | `security` | Automatic-updates mode set on the first tooling install (`off`, `security`, `all`)          |
| `UPDATES_UNINSTALL_ON_DEACTIVATION` | `false`    | `true`: removing the add-on from a running service also removes the tooling from the server |

`UPDATES_DEFAULT_AUTOMATIC` only applies when Decabill never set automatic updates on the server before (marker `/etc/decabill/update-manager/automatic-updates`). Afterwards the customer's choice in the tab stays, also across reinstalls. Customers can pick the mode with the order (**Automatic updates**, preset with the admin default); without a choice, Decabill reads the default from the live catalog add-on. `UPDATES_UNINSTALL_ON_DEACTIVATION` is an admin setting and always read from the live catalog add-on, never from an order. `UPDATES_UNINSTALL_ON_DEACTIVATION` accepts `true`, `1` or `yes` in any case.

## The tab

| Area        | Content                                                                                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Left column | **System updates**: package managers (pending count, security count, up to date) and unsupported managers found on the host (zypper, pacman, apk; read only), then the **update tasks** (newest first, running on top)                           |
| Manager     | Facts (pending, security, held, operating system, reboot, tooling), **Pending updates** table with multi-select, **Held packages**, and for the system manager (apt or dnf) **Automatic updates** and the host's **Recent package transactions** |
| Task        | Action, package manager, packages, status, start, end, exit code, who started it, and its output (streams while the task runs)                                                                                                                   |
| Notices     | **Reboot required** (with the packages that need it) and **tooling not installed** (with **Install**) above the system manager                                                                                                                   |

### What each package manager supports

| Manager  | Upgrade | Security only | Install | Remove | Hold                    |
| -------- | ------- | ------------- | ------- | ------ | ----------------------- |
| apt      | yes     | yes           | yes     | yes    | yes (`apt-mark hold`)   |
| dnf      | yes     | yes           | yes     | yes    | yes (`dnf versionlock`) |
| snap     | yes     | no            | yes     | yes    | no                      |
| Flatpak  | yes     | no            | no      | yes    | no                      |
| Homebrew | yes     | no            | yes     | yes    | yes (`brew pin`)        |

Security updates: apt marks updates from a `-security` suite; dnf uses its security advisories (`updateinfo`). Homebrew runs as the Linux user that owns its prefix (`/home/linuxbrew/.linuxbrew` or `~/.linuxbrew`), never as root.

### Tasks

Every change runs as a **task**: a transient systemd unit on the host (`decabill-update-manager-<id>`), so it keeps running when the SSH session or agent connection drops. Its output goes to `/var/lib/decabill/update-manager/runs/` and is shown live in the tab. Only one task runs per service at a time. Package changes hold the host-wide package lock shared by the add-ons (`/run/decabill-pkg.lock`), so they never collide with another add-on's install.

| Task              | What happens                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Check for updates | Refreshes the package lists (`apt-get update`, `dnf makecache`, `flatpak update --appstream`, `brew update`)                       |
| Upgrade all       | apt: `apt-get upgrade --with-new-pkgs` (never removes packages); dnf: `dnf upgrade`; snap, Flatpak, Homebrew: their upgrade        |
| Security only     | apt: only the packages from `-security` suites; dnf: `dnf upgrade --security`                                                      |
| Upgrade selected  | Only the selected packages                                                                                                         |
| Install / remove  | Named packages (dialog: names separated by spaces, commas or line breaks)                                                          |
| Hold / release    | Held packages get no updates (also no security updates) until released                                                             |
| Automatic updates | `off`, `security` or `all` (see below)                                                                                             |
| Reboot            | Restarts the server after 15 seconds; refused while a task runs or a [Network](./network-manager.md) change waits for confirmation |

apt runs non-interactively and keeps changed configuration files (`--force-confold`); `needrestart` restarts services on its own. Every apt task first finishes an interrupted dpkg run (`dpkg --configure -a`), for example after a task was stopped. Upgrading security updates or selected packages skips held packages (they stay held). apt package names are used only when a package with exactly that name exists (no patterns), and never end with `-`. dnf installs never remove installed packages (`allowerasing` off).

**Protected packages** are never removed, neither by name nor as a dependency of a removal, nor by the conflicts of a package being installed or upgraded (apt's dry run is checked first, for example `sysvinit-core` would remove `systemd-sysv`): SSH server, systemd, the C library, the package manager, `cloud-init`, kernels and boot loaders, the base snaps, the update tooling, and the Docker packages or ClamAV while the [Containers add-on](./container-manager.md) or the [Antivirus](./antivirus.md) add-on is active on the service.

### Automatic updates

| Mode       | apt (unattended-upgrades)                                                | dnf (dnf-automatic)                      |
| ---------- | ------------------------------------------------------------------------ | ---------------------------------------- |
| `off`      | `APT::Periodic::Unattended-Upgrade "0"`                                  | `dnf-automatic.timer` disabled           |
| `security` | Only the distribution's security archive (`${distro_codename}-security`) | `upgrade_type = security`, timer enabled |
| `all`      | Every configured repository (`origin=*`)                                 | `upgrade_type = default`, timer enabled  |

Decabill writes its own files (`/etc/apt/apt.conf.d/21decabill-auto-upgrades` and `52decabill-unattended-upgrades`) instead of editing the distribution's; on dnf it sets `upgrade_type` and `apply_updates = yes` in `/etc/dnf/automatic.conf`.

### Tooling

| Step     | apt images            | dnf images (Rocky, Alma, CentOS Stream)                                                  |
| -------- | --------------------- | ---------------------------------------------------------------------------------------- |
| Installs | `unattended-upgrades` | `dnf-automatic`, `dnf-plugins-core` (needs-restarting), `python3-dnf-plugin-versionlock` |

The install waits for cloud-init, takes the package lock and installs only what is missing; Decabill records what it installed. While the add-on is active, the tooling cannot be removed (neither in the tab nor through the API). It is removed only when the add-on leaves the service and the catalog add-on has `UPDATES_UNINSTALL_ON_DEACTIVATION` set; then Decabill removes only those packages and its own files; the package managers, and the distribution's own automatic-update setting, stay. A subscription teardown never touches the server (it is deleted).

## REST API

Requires an **active** subscription add-on with `moduleKey: update-manager` and a server that is reachable through its node agent or over SSH.

| Audience | Method | Path (`/subscriptions/{subscriptionId}/items/{itemId}/update-manager/…`)        | Scope                  |
| -------- | ------ | ------------------------------------------------------------------------------- | ---------------------- |
| Customer | GET    | `overview` (live: managers, pending updates, held, reboot, automatic updates)   | `system_updates:read`  |
| Customer | GET    | `history` (host package transactions)                                           | `system_updates:read`  |
| Customer | GET    | `runs`                                                                          | `system_updates:read`  |
| Customer | GET    | `runs/{runId}` (with output; live while running)                                | `system_updates:read`  |
| Customer | POST   | `refresh` (`manager` optional)                                                  | `system_updates:write` |
| Customer | POST   | `upgrade` (`manager`, `scope: all\|security\|packages`, `packages`)             | `system_updates:write` |
| Customer | POST   | `packages/install`, `packages/remove` (`manager`, `packages`)                   | `system_updates:write` |
| Customer | POST   | `packages/hold` (`manager`, `packages`, `hold`)                                 | `system_updates:write` |
| Customer | PUT    | `automatic-updates` (`mode`)                                                    | `system_updates:write` |
| Customer | POST   | `reboot` (`confirm: true`)                                                      | `system_updates:write` |
| Customer | POST   | `tooling/install`                                                               | `system_updates:write` |
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/update-manager/…` | `system_updates:admin` |

Writes answer `202` with the new task (`id`, `action`, `manager`, `packages`, `option`, `status`, `exitCode`, `initiator`, `startedAt`, `finishedAt`); `reboot` needs the body `{ "confirm": true }` (400 otherwise) and answers `{ scheduledAt }`; while a Network change waits for confirmation it answers `409`. A second task while one runs answers `409`. At most 200 packages per request; names must match the manager's package name format.

The item detail carries `addonSummaries['update-manager']` (`pendingCount`, `securityCount`, `rebootRequired`, `automaticUpdates`, `lastCheckedAt`) from the last check.

## Periodic jobs

| Job             | Interval                                                  | What it does                                                                                     |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `check-updates` | `BILLING_UPDATE_MANAGER_CHECK_INTERVAL` (default 6 hours) | Reads the package state of every service with the add-on into `billing_update_manager_summaries` |
| `sync-runs`     | 1 minute                                                  | Finishes tasks that ended on their host (webhook once per task)                                  |

| Setting                                     | Default    | Meaning                                                          |
| ------------------------------------------- | ---------- | ---------------------------------------------------------------- |
| `BILLING_UPDATE_MANAGER_CHECK_INTERVAL`     | `21600000` | Check interval (ms); restart required                            |
| `BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY`  | `3`        | Servers checked in parallel                                      |
| `BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS` | `90`       | Finished tasks (rows and their output files on the servers) kept |

The settings appear under **Administration → Settings → Add-ons → Updates**. The checks read the local package caches only; the distributions refresh them daily themselves (`apt-daily.timer`, `dnf-makecache.timer`).

## Node agent

With a connected [node agent](./node-agent.md), every Updates command runs through the agent (purposes `update-manager` and `update-manager-setup` in the agent's action history); otherwise over SSH.

## Security

- Customer routes require subscription ownership; missing ownership returns 404
- Admin routes require ADMIN or MANAGER plus `system_updates:admin`
- Customer routes return 403 while the service is suspended; admin routes stay available; the check job skips suspended services
- Package names are checked against the manager's format before any command and quoted; actions, scopes and modes come from fixed lists
- Removal of protected packages is refused by name and by a dry run on the host
- SSH targets must be literal IPv4/IPv6 addresses; package output never appears in webhooks

## Notifications

| Event                     | Channel            | When                                                                              |
| ------------------------- | ------------------ | --------------------------------------------------------------------------------- |
| `addon.action_performed`  | Webhook (no email) | A task was started or a reboot scheduled (audit `update_manager.<type>.<action>`) |
| `system_update.completed` | Webhook (no email) | A task finished successfully                                                      |
| `system_update.failed`    | Webhook (no email) | A task failed, ended without a result (e.g. reboot) or timed out                  |
| `addon.collection_failed` | Webhook (no email) | The package state could not be read, or the tooling setup failed                  |

`system_update.*` carries `subscriptionId`, `itemId`, `runId`, `addonKey`, `moduleKey`, `action`, `manager`, `packageCount` and `exitCode` (never package output). See [Webhooks](./webhooks.md).

## Related

- [Addons](./addons.md)
- [Containers](./container-manager.md)
- [Service details](./service-details.md)
- [Node agent](./node-agent.md)
