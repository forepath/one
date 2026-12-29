<!-- nav: Backups -->

# Backups

First-party Decabill add-on module that backs up a service to **storage the customer brings along** and restores it: the entire server, folders, Docker Compose projects, volumes or applications of the [Application Store](./application-store.md). Backups are encrypted on the server before they leave it, run every night by default and work the same on every provider. Snapshots or backups of the provider are a separate thing and are not touched.

Customers open **Backups** and **Backup targets** in the **Modules** tab of the dashboard; every service with the add-on shows a **Backups** tab on the [service details](./service-details.md) page. Admins find the backups and targets of all customers in the **Extensions** area of the sidebar.

The Backups add-on is a **self-contained first-party contributor**:

- **Backend** (`contributors/backup-manager`): Nest module with its controllers, services, entities, repositories, settings, worker job and the add-on module definition. Containers and applications are read through the internal module APIs of the [Containers](./container-manager.md) and Application Store add-ons.
- **Console** (`contributors/backup-manager`): service tab, the two pages, setting labels and notifications.

## Overview

| Aspect           | Detail                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog key      | `backup-manager`                                                                                                                                                |
| Module key       | `backup-manager`                                                                                                                                                |
| Type             | `module` (first-party contributor), integrated add-on (always in the catalog, cannot be deleted)                                                                |
| Optional modules | `container-manager` and `application-store` (`optionalModules`): when active on the service, their projects, volumes and applications can be selected in a plan |
| Service tab      | `id: backups`, label `Backups`, `order: 115`                                                                                                                    |
| Navigation       | Customer and admin: `backups` (backups and restores of all services) and `backup-targets`                                                                       |
| Compatibility    | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (the built-in provisioning set)                                                        |
| Activation       | Installs the tools in the background and creates the plan **Nightly**                                                                                           |
| Deactivation     | Ends the plans; existing backups stay on the target, listed and restorable. Refused while a restore runs                                                        |
| Pricing          | Registered with price `0`; configurable by the admin like any other add-on                                                                                      |

Backups is an **integrated add-on** (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)). Admins attach it to plans like any other add-on.

### Config fields (catalog defaults)

| Key                                 | Default | Meaning                                                                                                                                    |
| ----------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `BACKUPS_UNINSTALL_ON_DEACTIVATION` | `false` | `true`: removing the add-on from a running service also removes the backup tools from the server. Always read from the live catalog add-on |

## Targets

A target belongs to a customer and serves all of their services. The first target is the **default**; another one can be made the default at any time. Admins can manage targets on behalf of a customer, but nobody can read stored credentials. Customers can prepare targets before a service has the add-on. When no active plan offers it and none of their services has it, creating and changing targets is refused (`403`, `code: ADDON_NOT_OFFERED`); viewing and deleting them stays possible.

| Type   | Connection                                                                     | Login                                       |
| ------ | ------------------------------------------------------------------------------ | ------------------------------------------- |
| S3     | Any S3-compatible storage: endpoint (empty for AWS), region, bucket, folder    | Access key and secret key                   |
| SFTP   | Server, port, folder; the host key is stored at the first connection (pinned)  | Password or private key (with a passphrase) |
| FTPS   | Server, port, folder; explicit or implicit TLS                                 | User name and password                      |
| FTP    | Server, port, folder; the console warns, because the login travels unencrypted | User name and password                      |
| WebDAV | URL, folder                                                                    | User name and password (optional)           |

**Test connection** runs on the server of one of the customer's services, never from Decabill: it writes a small file, reads it back and deletes it. When the address of a target changes, the login has to be entered again, so stored credentials only ever go to the server they were entered for.

A target that a plan is pinned to, or that a backup or restore is using, cannot be deleted. Deleting a target removes it and the list of its backups from Decabill; the data on the target stays.

## Plans

A plan says **what** is backed up, **when**, **where to** and **how long** it is kept. A service can have up to 20 plans.

| Part      | Options                                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contents  | Entire server, or any mix of folders, applications, Compose projects and Docker volumes; entries to leave out                                                     |
| Schedule  | Every 1, 2, 3, 4, 6, 8 or 12 hours, daily, weekly or monthly, in a time zone of choice                                                                            |
| Target    | **Default target** (follows when the default changes) or a fixed target. Older backups stay on the target they were made on                                       |
| Method    | **Incremental** (only changes are stored; optionally a new complete copy every week, month or quarter) or **Full** (every backup is a complete, independent copy) |
| Retention | Number of daily, weekly and monthly backups (default 7, 4 and 3). Backups from the last 24 hours always stay                                                      |
| Option    | Stop containers while their files are copied (off by default)                                                                                                     |

Activating the add-on creates the plan **Nightly**: entire server, incremental, default target, at a time between 01:00 and 05:00 that is spread over the services. Without a target the plan stays enabled and shows **Waiting for a target**; the tab, the summary and the staff to-do list point it out. It starts on its own once a target exists.

### What a backup contains

- **Entire server**: every file on local file systems, without scratch space (`/tmp`, `/run`, swap), the systemd journal, container images and network mounts.
- **Projects and applications**: the project folder, its volumes and the folders it mounts.
- **Databases** are exported while they run: PostgreSQL, MySQL, MariaDB and MongoDB in containers and, for the entire server, on the server itself. When an export fails, the backup is **completed with notes**; the files of the database are part of it either way.

Every backup set is checked after the upload on FTP and FTPS targets and once a week on the others. When a check finds errors, the next backup starts a new complete copy.

## Restore

| What              | Where to                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- |
| Files and folders | Their original place or another folder                                                   |
| Compose projects  | Their original folder, with volumes; databases are imported from the export              |
| Docker volumes    | The volume of the same name                                                              |
| Database exports  | As files into a folder                                                                   |
| Entire server     | A server with the same operating system version and architecture; it restarts at the end |

Every restore can go to the **same service or another service of the same customer** that has the add-on. Before something gets replaced, Decabill makes a **safety backup** (can be switched off); if it fails, nothing is changed. Existing projects and volumes are only replaced when that is explicitly allowed.

An **entire-server** restore keeps what the destination needs to stay reachable: boot loader and kernel, disks, network, host name, SSH access and keys, and everything Decabill manages (for example the node agent). Files in `/mnt` and `/media`, where attached disks usually lie, are left out as well; the restore says so, and they can be restored as files. It needs an explicit confirmation in the console.

To bring back the data of a database container, restore its **project**: its export is imported before the applications connect.

### Recovery kit

Customers can download a **recovery kit** for each service: a text file with the folders and encryption passwords of its backups. Together with the login of the target it opens the backups with [restic](https://restic.net) and without Decabill. The download needs the account password and, if the account has one, the second factor. Admins cannot download it.

## Tools on the server

| Tool   | Version  | Purpose                                          |
| ------ | -------- | ------------------------------------------------ |
| restic | `0.20.0` | Encrypted, deduplicated backup sets              |
| rclone | `1.76.1` | Connection to SFTP, FTPS, FTP and WebDAV targets |

Both are installed to `/opt/decabill-backup` with pinned checksums (amd64 and arm64) and do not touch packages of the distribution. The tab shows when the installation failed and offers another attempt. Backups and restores run on the server as detached systemd units and go on when the connection to Decabill drops. Only one of them runs per server at a time.

## REST API

| Audience | Method | Path                                                                                    | Scope           |
| -------- | ------ | --------------------------------------------------------------------------------------- | --------------- |
| Customer | GET    | `/subscriptions/{subscriptionId}/items/{itemId}/backup-manager` (status and plans)      | `backups:read`  |
| Customer | GET    | `…/backup-manager/content-options` (projects, volumes and applications)                 | `backups:read`  |
| Customer | POST   | `…/backup-manager/setup` (install the tools again)                                      | `backups:write` |
| Customer | POST   | `…/backup-manager/plans`; PUT, DELETE `…/plans/{planId}`; POST `…/plans/{planId}/run`   | `backups:write` |
| Customer | POST   | `…/backup-manager/recovery-kit` (account password and second factor)                    | `backups:write` |
| Customer | GET    | `/contributor/addon/backup-manager/services`                                            | `backups:read`  |
| Customer | GET    | `/contributor/addon/backup-manager/targets`, `…/targets/{id}`                           | `backups:read`  |
| Customer | POST   | `…/targets`; PUT, DELETE `…/targets/{id}`; POST `…/targets/{id}/default`, `…/{id}/test` | `backups:write` |
| Customer | GET    | `…/backups`, `…/backups/{id}`, `…/backups/{id}/browse`                                  | `backups:read`  |
| Customer | POST   | `…/backups/{id}/cancel`, `…/backups/{id}/restore`; DELETE `…/backups/{id}` (`keepData`) | `backups:write` |
| Customer | GET    | `…/restores`, `…/restores/{id}`                                                         | `backups:read`  |
| Customer | POST   | `…/restores/{id}/cancel` (only before it starts to change anything)                     | `backups:write` |
| Admin    | same   | The same paths below `/admin/billing/…`, without the recovery kit                       | `backups:admin` |

The item detail carries `addonSummaries['backup-manager']` (`planCount`, `waitingForTarget`, `failing`, `lastSuccessAt`, `nextRunAt`). `DELETE …/backups/{id}?keepData=true` only removes the entry, for example when no server can reach the target anymore.

## Periodic jobs and settings

| Job             | Interval                                  | What it does                                                                                           |
| --------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `backup-runner` | `BILLING_BACKUPS_INTERVAL` (default 30 s) | Starts due backups, follows running backups and restores, applies the retention, reports overdue plans |

| Setting                        | Default         | Meaning                                                          |
| ------------------------------ | --------------- | ---------------------------------------------------------------- |
| `BILLING_BACKUPS_INTERVAL`     | `30000`         | Worker interval (ms); restart required                           |
| `BILLING_BACKUPS_CONCURRENCY`  | `5`             | Servers contacted in parallel                                    |
| `BILLING_BACKUPS_TIMEZONE`     | `Europe/Berlin` | Time zone of the **Nightly** plan                                |
| `BILLING_BACKUPS_MAX_HOURS`    | `24`            | Longest run of a backup or restore                               |
| `BILLING_BACKUPS_HISTORY_DAYS` | `90`            | How long failed and canceled runs stay in the history            |
| `BILLING_BACKUPS_SAFETY_DAYS`  | `14`            | How long safety backups made before a restore stay on the target |

The settings appear under **Administration → Settings → Add-ons → Backups**.

A plan is **overdue** when it had no usable backup for twice its interval, at least one day. Suspended services are not backed up until the suspension is lifted.

## Node agent

With a connected [node agent](./node-agent.md), every command runs through the agent (purposes `backup-manager` and `backup-manager-setup` in the agent's action history); otherwise over SSH.

## Security

- Backups are encrypted on the server with a random password per service; the storage provider only sees encrypted data, also on FTP targets
- Target credentials and encryption passwords are stored encrypted, are never returned by the API and never appear in logs, webhooks or the action history
- On the server, credentials exist only in memory (`tmpfs`, root only) while a run uses them
- Decabill never connects to a target itself; tests run on the customer's own server
- Customer routes require ownership of the service, target or backup (404 otherwise); admin routes require ADMIN or MANAGER plus `backups:admin`
- Customers can only restore to their own services; both the source and the destination are checked
- Folders are checked against system locations before a restore; names and paths are quoted and passed literally
- Write access to a target is enough to delete the backups on it. Use a bucket with versioning or object lock where that matters. See [DR-011](../security/accepted-risks.md#dr-011-backups-to-customer-storage)

## Notifications

| Event                                               | Channel              | When                                                                        |
| --------------------------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| `backup.completed`                                  | Webhook              | A backup finished (also with notes)                                         |
| `backup.failed`                                     | Webhook, live, email | A backup failed                                                             |
| `backup.overdue`                                    | Webhook, live, email | A plan had no usable backup for longer than its schedule allows (once)      |
| `backup_restore.completed`, `backup_restore.failed` | Webhook, live        | A restore finished                                                          |
| `backup_target.missing`                             | Webhook, live        | The customer has no target, but a service waits for one                     |
| `addon.action_performed`                            | Webhook              | A target, plan, backup or restore was changed by a user (audit `backups.*`) |

Emails use the routing group **Service** (see [Email notifications](./email-notifications.md)). The [action center](./action-center.md) lists services with failed or overdue backups and services without a target. Payloads never contain addresses, credentials, file names or output of a backup. The charts **Backup size**, **New data per backup** and **Backup duration** appear in the monitoring section of the service ([Service metrics](./service-metrics.md)).

## Related

- [Addons](./addons.md)
- [Containers](./container-manager.md)
- [Application Store](./application-store.md)
- [Service details](./service-details.md)
- [Accepted risks](../security/accepted-risks.md)
