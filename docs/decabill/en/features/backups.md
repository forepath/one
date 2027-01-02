<!-- nav: Backups -->

# Backups

First-party Decabill add-on module that backs up a service to **storage the customer brings along** and restores it: the entire server, folders, Docker Compose projects, volumes or applications of the [Application Store](./application-store.md). Backups are encrypted on the server before they leave it, run every night by default and work the same on every provider. Snapshots or backups of the provider are a separate thing and are not touched.

Customers open **Backups** and **Backup targets** in the **Modules** tab of the dashboard; every service with the add-on shows a **Backups** tab on the [service details](./service-details.md) page. Admins find the backups and targets of all customers in the **Extensions** area of the sidebar.

The Backups add-on is a **self-contained first-party contributor**:

- **Backend** (`libs/domains/decabill/contributors/backup-manager/backend`): a library of its own with controllers, services, entities, repositories, settings, the worker job, emails, the scripts for the servers and one root file (`backup-manager.contributor.ts`) that declares everything it adds. Containers and applications are read through interfaces that the [Containers](./container-manager.md) and Application Store add-ons fulfil; Backups also works without them.
- **Console** (`libs/domains/decabill/contributors/backup-manager/console`): a library of its own with the root file `backup-manager.contributor-ui.ts`, the service tab, the two pages, its NgRx store, setting labels and notifications.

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

The connection test and every backup compare the SFTP host key in the same way. Only the key types that are stored are used: one stored key is enough, even if the server offers more types. If the server shows a different key, or no longer offers any stored type, the access is refused until you enter the new key. To enter a key yourself, paste the line from the key file of the server, for example `ssh-ed25519 AAAA...`. The stored keys belong to the server and port: they stay when only the folder or the login changes, and are removed when the server or port changes. Over the API, leave out `hostKeys` to keep them; an empty list removes them, and the next connection trusts the key the server shows.

**Test connection** runs on the server of one of the customer's services, never from Decabill: it writes a small file, reads it back and deletes it. When the address of a target changes, the login has to be entered again, so stored credentials only ever go to the server they were entered for.

A target that a plan is pinned to, or that a backup or restore is using, cannot be deleted. Deleting a target removes it and the list of its backups from Decabill; the data on the target stays.

## Plans

A plan says **what** is backed up, **when**, **where to** and **how long** it is kept. A service can have up to 20 plans.

| Part       | Options                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Contents   | Entire server, or any mix of folders, applications, Compose projects and Docker volumes; entries to leave out                                                                                                            |
| Schedule   | Every 1, 2, 3, 4, 6, 8 or 12 hours, daily, weekly or monthly, in a time zone of choice                                                                                                                                   |
| Target     | **Default target** (follows when the default changes) or a fixed target. Older backups stay on the target they were made on                                                                                              |
| Method     | **Incremental** (only changes are stored; optionally a new complete copy every week, month or quarter) or **Full** (every backup is a complete, independent copy)                                                        |
| Retention  | Number of daily, weekly and monthly backups (default 7, 4 and 3). Backups from the last 24 hours always stay                                                                                                             |
| Containers | Keep running (default), [pause for a consistent copy](#consistent-copy-with-paused-containers) or stop until everything is uploaded. Tasks of a [swarm](#servers-in-a-docker-swarm) are never stopped, but can be paused |

Activating the add-on creates the plan **Nightly**: entire server, incremental, default target, at a time between 01:00 and 05:00 that is spread over the services. Without a target the plan stays enabled and shows **Waiting for a target**; the tab, the summary and the staff to-do list point it out. It starts on its own once a target exists.

### What a backup contains

- **Entire server**: every file on local file systems, without scratch space (`/tmp`, `/run`, swap), the systemd journal, container images and network mounts.
- **Projects and applications**: the project folder, its volumes and the folders it mounts.
- **Databases** are exported while they run: PostgreSQL, MySQL, MariaDB and MongoDB in containers and, for the entire server, on the server itself. When an export fails, the backup is **completed with notes**; the files of the database are part of it either way.

Every backup set is checked after the upload on FTP and FTPS targets and once a week on the others. When a check finds errors, the next backup starts a new complete copy.

Volumes that another folder on the server backs (`bind` driver options, and the volumes of swarm services that Decabill pins to a server) are read from that folder. Docker shows their data at the usual mount point only while a container uses them; an empty mount point is never saved as if it were the data. When the folder of a pinned volume is missing or was emptied, the backup says so in its notes, and fails if there was nothing else to save.

### Links in folders of containers

A container can replace a folder in its volumes with a link to any place on the server. Backups and restores run as root, so Decabill never follows such a link:

- **Links are stored as links.** What they point to is not part of the backup unless its folder is selected as well.
- **Left out:** a selected folder that can only be reached through a link in a folder that containers can write to. The backup is completed with a note that names it. Select the folder the link leads to instead.
- **Restores are refused** when such a link decides where the files would go. Choose another folder.
- Links outside of these folders, for example `/srv/data` on another disk, work as usual. Only links that lead to `/etc`, `/root/.ssh` or `/var/spool` are never followed, except for links directly in `/`, `/etc` or `/var`, such as `/etc/init.d` on Red Hat systems: select the real folder.
- **Containers that are gone:** Decabill remembers which folders were connected to containers at the time of a backup or restore, at most 5,000. A link stays unsafe after its container was removed. A container that came and went between two backups is not known.
- **Docker must answer:** when Docker is installed but does not answer, nothing is backed up or restored, because the folders of the containers are not known. This does not apply when you switched Docker off on purpose, or to the restore of an entire server.
- **Second path to the same folder:** if you connect a folder of a container to another place yourself (`mount --bind`), Decabill cannot tell that containers write there. Select the original folder.

### Network drives

A network drive whose server does not answer is left out, and everything else is backed up. A note names it when it is part of the selection. Restores to such a drive are refused.

### Consistent copy with paused containers

Files that change during the copy may not match each other afterwards. With **Pause containers for a consistent copy** (per plan, off by default) all files come from the same moment, and the containers only stand still for seconds:

1. Databases are exported as always.
2. The data is copied to a second place on the server while everything runs, and once more what changed meanwhile.
3. All containers that can write to this data are paused, also swarm tasks. Only the last changes are copied, then the containers go on.
4. The backup is uploaded from the copy, and the copy is removed.

- **A paused copy is like the state after a power cut.** Databases can usually start from it, but nothing was closed properly. The database exports stay the main backup of databases.
- **Longest pause**: 5 to 300 seconds, 60 by default. A timer on the server ends the pause, also when the backup is killed, the connection drops or Decabill is not reachable. A restart of the server ends it as well.
- **Free disk space**: the second copy needs room for the data plus a reserve (5 % of the disk, at least 1 GiB). Without it nothing is paused.
- **Not consistent**: when the time is not enough, a container was replaced or resumed during the pause, the space is missing or the copy fails, the containers go on and the backup is completed with a note that names the reason. Its files are then like those of a backup without the pause.
- **Replaced folder**: a folder that a container replaces with a link in the meantime is never copied from its new place. If that happens before the copy begins, the folder is copied without the pause, and the notes name it.
- Containers that somebody else paused stay paused. While they are, their databases cannot be exported.
- Data on network storage is not copied to the server; the notes name such folders. With the entire server, network mounts are not part of the backup at all.
- Stopping and pausing exclude each other. Plans without the option work as before.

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

Containers that belong to no Compose project are not started again after an entire-server restore, because their start command is not part of the backup. Their volumes and folders are back: start them yourself.

To bring back the data of a database container, restore its **project**: its export is imported before the applications connect.

If a project cannot be restored completely, its containers stay stopped, because part of its files are old and part are new. A note names the project, also when the restore was cut off (for example by a restart of the server): restore it again, or start it in Containers as it is. When a restore ends before it wrote anything, the containers start again by themselves.

### Servers in a Docker swarm

Tasks of a swarm run as containers on a server, but only the swarm decides about them: Docker replaces a stopped task at once. Decabill therefore never stops or starts them.

| Part                                                    | In the backup of a server                                                                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Volumes on this server                                  | Yes, copied while the tasks run or with [paused containers](#consistent-copy-with-paused-containers). With **stop containers**, the tasks run on and the backup names their services in its notes |
| Databases of tasks on this server                       | Yes, as an export; it is the better source than the copied files                                                                                                                                  |
| Tasks, volumes and databases on other servers           | No. Every server of the swarm needs its own plan                                                                                                                                                  |
| Compose file and `.env` of a stack                      | No. They are stored in Decabill, not on the server; keep a copy elsewhere                                                                                                                         |
| The swarm itself (membership, services, networks, keys) | No                                                                                                                                                                                                |

To restore data of a stack:

1. Scale the services that use the volume to 0 in the [swarm](./container-manager.md). As long as one of their tasks runs, restoring the volume, or files in it, is refused before anything changes. This includes services that fail and start again and again. If a task starts while a normal volume is written, the restore ends as failed and names the service: scale it to 0 and restore again. A global service cannot be scaled: remove its stack and deploy it again afterwards.
2. Restore the volume on the server that holds it.
3. Scale the services up again.
4. For databases, the export is left in `/var/lib/decabill/backup-manager/exports` on the server, because no task runs that could take it. Import it when the copied files are not usable, for example for PostgreSQL with `docker exec -i <container> psql -U <user> -d postgres < <file>`. If a task of the service already runs again on the restored volume, Decabill imports the export into it: other connections to the database are closed and new ones kept out until it is done. See [When an import fails](#when-an-import-fails).

Volumes that Decabill pins to a server are locked during the restore: their services cannot start until all data is there. If the restore fails or the server restarts in between, they stay down instead of starting with empty or half restored data. Restore again to open the lock. A completed restore notes on the server when it ran and how old the backup is; the [swarm](./container-manager.md#move-local-data-to-another-server) uses this when a service moves. When it breaks off before anything was written, for example because the target cannot be reached, everything is put back as it was and the service can start.

Single files and folders in such a volume are restored under the same lock. This is refused when the volume is missing or blocked, because a few files do not make it complete: restore the entire volume then.

#### When an import fails

- **Earlier data back:** when the export cannot be imported into the running task, Decabill imports the data from before again and only then lets connections in. The restore reports this as a note.
- **Task replaced:** when the container restarts or the swarm replaces it before the import, nothing is imported, and the new container opens with the earlier data. When it happens during the import, Decabill puts the earlier data back; a volume that Decabill pins to the server stays blocked instead.
- **Database closed:** when the earlier data cannot be put back either, or the restore breaks off during the import, nobody gets into the half filled database, and the restore ends as failed. A volume that Decabill pins to the server is blocked in addition. To get out of it, scale the service to 0 and restore the volume again.
- **Not imported:** services on the network of the server (`host`) are left alone, because their connections cannot be kept out without cutting off the server. The export stays on the server.
- **Health check:** a health check that logs in to the database fails while it is closed, and the swarm would replace the container in the middle of the import. Decabill tries the check first and imports nothing when it fails. To use the backup, scale the service to 0 and restore the volume; checks such as `pg_isready` do not log in and work.
- **Too little disk space:** before the import, Decabill saves the data the database holds now. If there is no room for it (5 % of the disk, at most 1 GiB, always stay free), nothing is imported and the restore reports it as a note. A restore whose own exports do not fit ends as failed before anything is changed.
- **Incomplete export:** an export that was cut off is never imported, and nothing is removed for it. Decabill notes the size of each export with the backup and compares it before the import; for older backups without it, only the end of the export is checked.
- **Several exports for one database:** when a backup holds exports of several tasks of a service and only one of them runs on this server, only the export of that task is imported. The others stay on the server, and the restore reports it as a note. This also holds when the swarm replaces the task in the middle of the import.
- **Changed password:** an export of an entire database server brings its passwords along. When the password in the settings of the service no longer works after the import, the restore reports this as a note. Change one of them so that they match.

The exports, and the data from before when an import had begun, stay in `/var/lib/decabill/backup-manager/exports`. The names of these copies contain the time (UTC) and begin with what became of the data:

| Name               | Meaning                                                                                                   | Removed                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `put-back-…`       | The import failed, and this data was put back into the database completely. The copy is only a precaution | After 14 days, by the next backup or database import                                                                       |
| `before-restore-…` | The restore was not completed. This copy may be all that is left of the data from before                  | Never by Decabill. The log of each backup names their number and size. Delete them yourself when they are no longer needed |

After an import that worked, its copy is removed at once. PostgreSQL is closed with other login rules that apply only in the running container; `pg_hba.conf` in the data folder is never changed. MySQL, MariaDB and MongoDB are closed on the network, and MySQL and MariaDB are read-only as well: a program inside the database container with administrator rights can still write to them. Every lock ends with the container: a volume that is not pinned by Decabill is open again after a restart of the container, also with half imported data.

The state of the swarm in Docker's folder (membership and keys, usually `/var/lib/docker/swarm`) is never replaced; folders above it are restored without it.

#### Move a swarm service to another server

A service with local data is pinned to one server, and its data does not move by itself. The way there is a backup:

1. Scale the service to 0, so that nothing is written anymore.
2. Back up its volumes, and wait until the backup is completed without notes about them.
3. Restore the volumes with **another service** as destination: the server the service should move to. The volumes keep their ID there; folders mounted by path come back at the same path.
4. Use **Move to another server** for the volumes in the tab **Volumes** of the [swarm](./container-manager.md#move-local-data-to-another-server); this changes the pin of the service. This is refused as long as the data is not on the new server.
5. Scale the service up again and check the data.

The old volume stays on the old server and counts as outdated from then on. Delete it when it is no longer needed. If the old server is down, skip the backup and restore the latest one; switch the old server off first, so that the service never runs twice.

An **entire-server** restore to a member of a swarm is refused: remove the server from the swarm first. The restored server is not part of a swarm, whatever it was before. Add it to the swarm again and deploy the stacks; exports of their databases are in the folder above. Volumes that were pinned to the server come back with their data and ID.

### Applications after the loss of a server

Restored volumes keep the information about which project or application they belong to. Older backups do not contain it; it is then taken from the Compose file in the backup if it clearly declares the volume. Otherwise the volume is created without it, and the store refuses to install an application on it.

**The service is still the same** (for example its server was repaired): restore the application or the entire server. The store still knows the application, so updating, redeploying and removing work as before.

**The data goes to a new service:** the application runs there after the restore, but the store of the new service does not know it. To manage it in the store again:

1. Order the new service with the add-ons Backups, Containers and Application Store.
2. Restore the application (**Projects**) or the entire server with the new service as destination. Check that the application works. After restoring only its project, its web address answers again after step 5, because the store then installs the shared Traefik.
3. Write down the passwords and keys from the `.env` file of the project (`/opt/compose/as-<name>/.env`). Installing the application again overwrites this file, the restored database only accepts the old passwords, and some applications cannot read their data without the old keys.
4. Remove the project in **Containers** without its volumes. Installing over the running copy is refused.
5. Install the same application in the same version and under the same name in the store, and enter the old passwords and keys. It continues with the restored volumes.

If you only restored the volumes, nothing runs yet: continue with step 5. Update the application only after it works again.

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
- Folders are checked against system locations before a restore, and again on the server, where links show the real destination; links that a container could have made are never followed, not even when it makes them during a backup or restore; names and paths are quoted and passed literally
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
