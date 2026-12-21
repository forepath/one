<!-- nav: Antivirus -->

# Antivirus

First-party Decabill add-on module that runs the open-source virus scanner [ClamAV](https://www.clamav.net/) on a service's server: signature database and its updates, on-demand and scheduled scans, findings and a quarantine, all in an **Antivirus** tab on the [service details](./service-details.md) page.

Antivirus is a **self-contained first-party contributor**, like the [Container Manager](./container-manager.md):

- **Backend** (`contributors/antivirus`): Nest module with its controllers, services, entities, repositories, settings, collect job and the add-on module definition. The rest of Decabill only knows the generic add-on module hooks (service tabs, jobs, settings, `getServiceSummary`).
- **Console** (`contributors/antivirus`): the `antivirusContributorUi` module with the service tab, its NgRx store, HTTP service, types and the labels of its settings.

## Overview

| Aspect        | Detail                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| Catalog key   | `antivirus`                                                                                                  |
| Module key    | `antivirus`                                                                                                  |
| Type          | `module` (first-party contributor; integrated add-on)                                                        |
| Service tab   | `id: antivirus`, label `Antivirus`, `order: 120`                                                             |
| Activation    | Installs ClamAV in the background (see [Install and removal](#install-and-removal))                          |
| Deactivation  | ClamAV stays on the server, Decabill's scheduled scans stop (optionally ClamAV is removed)                   |
| Compatibility | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (same as the built-in provisioning) |
| Pricing       | Registered with price `0`; configurable by the admin like any other add-on                                   |

Antivirus is an **integrated add-on**: Decabill keeps its catalog add-on in every tenant (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)). It is always active and cannot be deleted; key, implementation type and module key are fixed. Attach it to plans like any other add-on.

### Config fields

Admin defaults on the catalog add-on (not shown in the order form). Decabill reads them from the **current** catalog add-on when it installs or deactivates, never from the values stored at order time; flags accept `true`, `1` or `yes` (any case):

| Field                                 | Default | Meaning                                                                                                   |
| ------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| `ANTIVIRUS_SCANNER_MODE`              | `auto`  | `auto`: resident scanner (clamd) from 3 GiB RAM, otherwise on demand; `daemon`; `on-demand`               |
| `ANTIVIRUS_UNINSTALL_ON_DEACTIVATION` | `false` | `true`: removing the add-on from a running service also removes ClamAV (never when the subscription ends) |

## The tab

| Area        | Content                                                                                                                                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left column | Groups with sticky headers: **Status** (ClamAV with signature freshness), **Scans** (newest first, with result), **Quarantine** (count), **Schedule**; one search; **+** starts a scan, refresh button                                                                                                                    |
| Status      | ClamAV version, signature count, last update, automatic updates, scanner, server memory; the databases (`main`, `daily`, `bytecode`) with version, build date and signatures; **Update signatures**; settings. ClamAV cannot be removed here while the add-on is active (see [Install and removal](#install-and-removal)) |
| Scan        | Who started it (manually, scheduled), target, start, end, scanned and infected files; while running the scanner output (refreshes every 10 seconds) and **Stop scan**; findings with **Move to quarantine** and **Delete file**                                                                                           |
| Quarantine  | Quarantined files with signature, date and size; **Restore** and **Delete file**                                                                                                                                                                                                                                          |
| Schedule    | Off, daily or weekly (day and time, server time); whole system or selected folders                                                                                                                                                                                                                                        |

Without ClamAV the list shows **Install ClamAV**. Every destructive action asks first. The actions in the content area are muted icon buttons (the label shows as tooltip). While a scan or an install runs, the tab refreshes every 15 seconds.

### Signatures

freshclam's service keeps the databases current (`Checks` per day, 1 to 50; the official mirror allows up to 24). **Update signatures** runs freshclam at once (its service is stopped for the run); a running resident scanner reloads the new signatures. Signatures older than three days are shown as **Outdated**. A private mirror can be set for new installs (see [Periodic collection](#periodic-collection)).

### Scanner mode

| Mode      | What it means                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| Resident  | `clamd` keeps the signatures in memory (about 1.2 GB); scans use `clamdscan --multiscan --fdpass` and start at once |
| On demand | No daemon; each scan runs `clamscan` and loads the signatures first (slower start, no memory used between scans)    |

### Scans

A scan covers the whole system (everything except `/proc`, `/sys`, `/dev` and `/run`) or up to 16 folders (absolute paths of letters, digits and `._/@+=,:~-`, without `.` or `..` segments). It runs on the server as its own systemd unit (`decabill-antivirus-<scanId>`), so it continues when the console is closed or SSH drops. One scan per service at a time: Decabill refuses a second start (a unique database index makes the check atomic), and the server itself skips a scheduled scan while another scan runs (a manual scan started next to a running one fails with exit code `75`). Scheduled scans run from the systemd timer `decabill-antivirus-scheduled.timer` without Decabill; the collect job adopts their results.

The scanner's exit codes map to the result: `0` clean, `1` infected files found, `2` with a summary: finished with warnings (unreadable files), anything else: failed. Up to 500 findings per scan are kept; the rest is counted (`findingsTruncated`). Finding records the parser refuses as untrusted (see [Quarantine](#quarantine)) are counted apart (`rejectedRecords`) and shown as a note: check those files on the server directly. The resident scanner (`clamdscan`) prints no file count, so **Scanned files** shows as unknown for its scans.

### Quarantine

Quarantined files move to `/var/lib/decabill/antivirus/quarantine` (directory `0700`, files `0600`, owner root) with their original path, mode and owner.

clamscan prints file names unescaped, so file names are untrusted: a name with a line break could make the log show a finding for any path. Every file action therefore checks on the server, right before it acts:

| Check                                                                                                                              | Quarantine               | Delete | Restore     | Refusal                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------ | ----------- | -------------------------------------------------------- |
| No symlink anywhere in the path (`realpath -e` equals the path), regular file, no control characters                               | yes                      | yes    | folder only | "contains a symbolic link …"                             |
| Same file as after the scan (`device:inode` recorded when the scan finished)                                                       | yes                      | yes    | -           | "The file changed since the scan"                        |
| The scanner still reports the file (rescan of that one file)                                                                       | yes                      | yes    | -           | "The scanner no longer reports this file"                |
| Not in a system location (`/etc`, `/usr`, `/bin`, `/sbin`, `/lib*`, `/boot`, `/proc`, `/sys`, `/dev`, `/run`, `/var/lib/decabill`) | pseudo file systems only | yes    | yes         | "Files in system folders cannot be deleted or restored"  |
| Target does not exist; folder belongs to root or the file's original owner                                                         | -                        | -      | yes         | "A file already exists …" or "… belongs to another user" |

Finding records the parser cannot trust (control characters, or a record that continues an unfinished file name on the line before) are dropped and only counted. A restored file is a new file: it can be handled again after the next scan.

## Install and removal

| When                                    | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add-on activated (order or later)       | In the background: wait for cloud-init, take the host package lock (`/run/decabill-pkg.lock`, shared with the other add-ons), install, download the signatures, start freshclam and (per scanner mode) clamd                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Install ClamAV** in the tab           | The same install                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Add-on deactivated on a running service | ClamAV stays; Decabill's scheduled scans stop. With `ANTIVIRUS_UNINSTALL_ON_DEACTIVATION=true` on the catalog add-on ClamAV is removed in the background: only the packages the install added (recorded in `/etc/decabill/antivirus/installed-packages`; kept when other packages depend on them, never core packages), the scan runner, the units and the scan files. The quarantine, ClamAV the server had before Decabill and EPEL stay. If an install still runs (for example after a quick re-activation), the removal waits for it in the background (checked every 15 seconds, up to 45 minutes; giving up is logged as a warning). Host errors never fail the deactivation |
| Subscription ends                       | Nothing on the server (it is deleted)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Packages per base image:

| Image                      | Packages                                                                                          | Services                            |
| -------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Ubuntu, Debian             | `clamav`, `clamav-daemon`, `clamav-freshclam`                                                     | `clamav-daemon`, `clamav-freshclam` |
| Rocky, Alma, CentOS Stream | EPEL (`epel-release`, CentOS Stream also `epel-next-release`), `clamav`, `clamd`, `clamav-update` | `clamd@scan`, `clamav-freshclam`    |

On Enterprise Linux the install also sets `LocalSocket` in `/etc/clamd.d/scan.conf` and the SELinux boolean `antivirus_can_scan_system`. Install output goes to `/var/log/decabill-antivirus-install.log`. A failed install publishes `addon.collection_failed`.

Decabill-owned files: `/etc/decabill/antivirus` (unit names, scanner mode, schedule), `/usr/local/lib/decabill/antivirus/scan.sh` (scan runner), `/var/lib/decabill/antivirus` (scan runs and quarantine), `decabill-antivirus-scheduled.service` / `.timer`.

## REST API

Requires an **active** subscription add-on with `moduleKey: antivirus` and a reachable server (connected [node agent](./node-agent.md), or SSH key and public IP).

| Audience | Method | Path (`/subscriptions/{subscriptionId}/items/{itemId}/antivirus/…`)        | Scope             |
| -------- | ------ | -------------------------------------------------------------------------- | ----------------- |
| Customer | GET    | `` (status and the latest 50 scans)                                        | `antivirus:read`  |
| Customer | GET    | `scans/{scanId}` (with findings; scanner output while running or failed)   | `antivirus:read`  |
| Customer | POST   | `scans` (`target: full\|paths`, `paths`)                                   | `antivirus:write` |
| Customer | POST   | `scans/{scanId}/cancel`                                                    | `antivirus:write` |
| Customer | POST   | `scans/{scanId}/findings/{findingId}/{quarantine\|delete}`                 | `antivirus:write` |
| Customer | GET    | `quarantine`                                                               | `antivirus:read`  |
| Customer | POST   | `quarantine/{entryId}/{restore\|delete}`                                   | `antivirus:write` |
| Customer | POST   | `signatures/update`                                                        | `antivirus:write` |
| Customer | PUT    | `schedule` (`frequency`, `time`, `weekday`, `paths`)                       | `antivirus:write` |
| Customer | PUT    | `settings` (`scannerMode`, `checksPerDay`)                                 | `antivirus:write` |
| Customer | POST   | `install` (background)                                                     | `antivirus:write` |
| Admin    | same   | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/antivirus/…` | `antivirus:admin` |

Customer writes are limited to 30 per minute. Host errors answer `409` with a generic message (never scanner output); a missing ClamAV shows as `installed: false` in the status.

The item detail carries `addonSummaries.antivirus` (`installed`, `signatureVersion`, `signaturesUpdatedAt`, `lastScanAt`, `lastInfectedCount`, `quarantineCount`, `lastCollectedAt`) from `billing_antivirus_summaries`.

## Periodic collection

The contributor job `collect-status` of the `antivirus` add-on module runs on the billing worker like the Container Manager's job:

| Setting                                 | Default  | Meaning                                                                                |
| --------------------------------------- | -------- | -------------------------------------------------------------------------------------- |
| `BILLING_ANTIVIRUS_COLLECT_INTERVAL`    | `300000` | Job interval (ms, clamped 15s to 24h; restart required)                                |
| `BILLING_ANTIVIRUS_COLLECT_CONCURRENCY` | `3`      | Servers read in parallel                                                               |
| `BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS` | `90`     | Scans (with findings) older than this are deleted, the scan files on the servers too   |
| `BILLING_ANTIVIRUS_DATABASE_MIRROR`     | empty    | HTTPS URL of a private ClamAV mirror (freshclam `PrivateMirror`), used by new installs |

The settings appear under **Administration → Settings → Providers → Add-ons → Antivirus**. Each run first applies the retention to the whole tenant (also scans of services whose add-on or subscription ended), then reads the status of every service, adopts scheduled scans and finishes scans that ended (findings, webhooks, email). Opening the tab does the same for that service, so results show without waiting for the job. Only one reader finishes a scan (an atomic status change from `running`); results are announced exactly once per scan.

## Security

- Customer routes require subscription ownership (others get 404), a live subscription and an active provisioned item; suspended services answer 403 to customers, admins keep access
- Admin routes require ADMIN or MANAGER and `antivirus:admin`
- Scan paths are validated (pattern, no `.` / `..`, at most 16) and quoted; finding paths reach the server only base64-encoded; ids are UUIDs
- Quarantine, delete and restore run the path checks of [Quarantine](#quarantine) on the server: no symlink anywhere in the path, same file as after the scan, rescan, no system locations; restore never overwrites and only writes into folders of root or the original owner
- Webhooks, audit entries and emails carry ids, counts and names only, never paths, signatures or scanner output
- Commands run as root through the node agent or SSH (see [Accepted risks](../security/accepted-risks.md))

## Notifications

| Event                       | Channel                     | When                                                  |
| --------------------------- | --------------------------- | ----------------------------------------------------- |
| `antivirus_scan.completed`  | Webhook                     | A manual or scheduled scan finished                   |
| `antivirus_scan.failed`     | Webhook                     | A scan failed or was interrupted (not when stopped)   |
| `antivirus_threat.detected` | Webhook and email (SERVICE) | A finished scan found infected files                  |
| `addon.action_performed`    | Webhook                     | A scan, finding, quarantine, schedule or setup action |
| `addon.collection_failed`   | Webhook                     | Status collection or the install failed               |

Scan events carry `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `scanId`, `kind`, `status`, `infectedFiles` and `scannedFiles`; `antivirus_threat.detected` the ids, `kind` and `infectedFiles`. The threat email follows the customer's [notification routing](./email-notifications.md) group **Service**. Actions are audited as `antivirus.<resourceType>.<action>` (for example `antivirus.scan.start`, `antivirus.finding.quarantine`, `antivirus.clamav.install`). See [Webhooks](./webhooks.md).

## Related

- [Addons](./addons.md)
- [Container Manager](./container-manager.md)
- [Service details](./service-details.md)
- [Node agent](./node-agent.md)
