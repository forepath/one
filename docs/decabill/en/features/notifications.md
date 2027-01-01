<!-- nav: Notifications -->

# Notifications

How the billing console tells you what happened: short toasts for every result and event, and a notification center that keeps the server events of your account and the feedback of the current browser tab.

## Toasts and the notification center

- **Toasts** appear at the top right below the top bar. Successes close after 5 seconds, infos after 7, warnings after 10; errors stay until you close them. Hovering or focusing a toast pauses its countdown. At most four toasts show at once, further ones wait. A toast with a target (a service, an invoice, a document) has an **Open** button.
- **Notification center**: the bell in the top bar (`bi-bell`) shows the number of unread notifications and opens a sidebar on the right with your stored server events and everything this tab showed as a toast, newest first. Search, a type filter (errors, warnings, successes, info) and **Unread only** narrow the list; entries can be opened, removed, marked as read or cleared.
- **Server events are stored per user**: every live event (see below) is kept for each of its recipients for 30 days, at most 500 per user. Read, removed and cleared notifications stay in sync across all your open tabs and devices, and events that arrived while you were offline appear after the next sign-in.
- **Console feedback stays in the tab**: toasts about your own actions (an invoice was saved, a save failed) are kept in memory only, up to 200 entries. Reloading the page, signing out or closing the tab clears them; other tabs keep their own feedback. Identical notifications within 10 seconds are merged into one entry with a counter.
- The notification center, the cart and the to-dos ([Action Center](./action-center.md)) share the right-hand sidebar: the one opened last closes the others.
- Inline messages stay where they describe a state (a page that could not load, an incomplete billing profile, an item out of stock, a one-time secret) and next to forms or dialogs you are filling in.

## Desktop notifications

The switch **Desktop notifications** at the bottom of the notification center enables system notifications for warnings and errors from the server while the tab is in the background or the window has no focus. Enabling it asks the browser for permission; if notifications are blocked for the site, the switch explains how to allow them. The setting applies to the current tab. In the desktop app, clicking a system notification brings the window to the front and opens the target.

## Customer events for admins and managers

Admins and managers see a second switch, **Customer events**, below it: it is off by default. With it on, they also receive the live events of all customers of the tenant (threats found, failed provisioning, failed payments, ...). The choice is stored per user (`GET` / `PATCH /notification-preferences`, PAT scope `employee_profile:admin`) and applies to every open tab right away. Recipients are fixed when an event is stored: turning the switch on later does not add past customer events to the history.

## Live events

Besides the console's own feedback, the billing manager pushes events over the Socket.IO namespace `socket/notifications` (see [API reference](../api-reference/README.md)). Customers receive the events of their own services, invoices and documents; admins and managers receive operations events and, with **Customer events** on, the customer events.

| Event                                                                                                                                                             | Shown as                                                                                         | Who                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `antivirus_threat.detected`                                                                                                                                       | Error                                                                                            | Customer, staff (customer events)                    |
| `antivirus_scan.completed` / `antivirus_scan.failed`                                                                                                              | Success / warning                                                                                | Customer, staff (customer events)                    |
| `system_update.completed` / `system_update.failed`                                                                                                                | Success / error                                                                                  | Customer, staff (customer events)                    |
| `network_change.applied` / `network_change.rolled_back`, `firewall_rule.created` / `.deleted`                                                                     | Success / warning, info                                                                          | Customer, staff (customer events)                    |
| `interconnect_peering.requested` / `.accepted` / `.revoked`                                                                                                       | Info                                                                                             | Network owners (both sides), staff (customer events) |
| `app_installation.installed` / `.updated` / `.uninstalled` / `.failed` / `.taken_down`                                                                            | Success, success, info, error, warning (failed ends with the next successful operation)          | Customer, staff (customer events)                    |
| `app_repository.sync_failed`                                                                                                                                      | Warning (ends with the next successful sync)                                                     | Staff                                                |
| `backup.failed` / `backup.overdue`, `backup_restore.completed` / `.failed`, `backup_target.missing`                                                               | Error, warning, success, error, warning (failed and overdue end with the next successful backup) | Customer, staff (customer events)                    |
| `alert.triggered` / `alert.resolved`                                                                                                                              | Severity of the alert, success (ends when the alert ends; quiet for alerts on an add-on notice)  | Customer, staff (customer events)                    |
| `dns_zone.activated`, `dns_zone.expiring` / `.expired` / `.records_left`                                                                                          | Success, warning                                                                                 | Customer, staff (customer events)                    |
| `domain.activated` / `.renewed`, `domain.failed` / `.renewal_failed` / `.expired`, `domain.expiring` / `.verification_required` / `.transfer_out`, `domain.ended` | Success, error, warning, info                                                                    | Customer, staff (customer events)                    |
| `customer_dns_account.verification_failed`                                                                                                                        | Error (ends when the account is verified again)                                                  | Customer, staff (customer events)                    |
| `customer_cloud_account.locked`, `customer_dns_account.locked`                                                                                                    | Warning (ends when the account is unlocked)                                                      | Customer, staff (customer events)                    |
| `customer_cloud_account.unlocked`, `customer_dns_account.unlocked`                                                                                                | Success                                                                                          | Customer, staff (customer events)                    |
| `addon.activated`, `addon.deactivated`, `addon.provision_failed`, `addon.teardown_failed`                                                                         | Success, info, error                                                                             | Customer, staff (customer events)                    |
| `addon.action_performed` (failed background actions only)                                                                                                         | Error                                                                                            | Customer, staff (customer events)                    |
| `subscription.provisioned` / `.provision_failed`, `subscription.config_changed` / `.config_change_failed`                                                         | Success / error                                                                                  | Customer, staff (customer events)                    |
| `subscription.service.suspended` / `.unsuspended`                                                                                                                 | Warning / success                                                                                | Customer, staff (customer events)                    |
| `payment.succeeded` / `payment.failed`, `invoice.issued`, `offer.sent`, `document.completed`                                                                      | Success / error, info                                                                            | Customer, staff (customer events)                    |
| `document.party.invited`                                                                                                                                          | Info (signature requested)                                                                       | The invited signer                                   |
| `addon.notice`                                                                                                                                                    | As sent by the add-on (see below)                                                                | Customer, staff (customer events)                    |
| `subscription.service.deletion_failed` / `.deletion_resolved`                                                                                                     | Error / success                                                                                  | Admins and managers                                  |
| `node_agent.offline` / `.online`, `node_action.failed`                                                                                                            | Warning / success, error                                                                         | Admins and managers                                  |
| `datev_export.completed` / `.failed`, `datev.debtor_range_exhausted`, `datev.creditor_range_exhausted`                                                            | Success / error                                                                                  | Admins and managers                                  |
| `accounting.bank_import.failed`, `accounting.financial_account.sync_failed`, `spool_job.failed`                                                                   | Error, warning                                                                                   | Admins and managers                                  |
| `search.reindex.failed`, `oss.threshold_exceeded`, `application.dependency_health_changed`, `addon.collection_failed`                                             | Success / error, warning                                                                         | Admins and managers                                  |

Events carry ids, names, numbers and statuses only (no emails, addresses, error texts, scan paths or logs). Each event is delivered live to the connected tabs and stored for its recipients (see [Stored history](#stored-history)); [webhooks](./webhooks.md), emails (with their [notification routing](./email-notifications.md)) and the action center keep their own delivery.

## Stored history

Every account (customers included) has its own history of server events. Recipients are resolved when an event is published: the account behind the customer profile, the admins and managers of the tenant for operations events, and the admins and managers with **Customer events** on for customer events (locked accounts are skipped). The event is stored once with one entry per recipient, each with its own read state.

| Endpoint                            | Scope                 | Description                                                                                        |
| ----------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /in-app-notifications`         | `notifications:read`  | Newest first: `{ items, unreadCount, nextBefore }`; `limit` 1 to 200 (default 100), `before` (ISO) |
| `POST /in-app-notifications/read`   | `notifications:write` | Marks `{ "ids": [...] }` (up to 500) or `{ "all": true }` as read (204)                            |
| `DELETE /in-app-notifications/{id}` | `notifications:write` | Removes one notification from the own history (204); other recipients keep theirs                  |
| `DELETE /in-app-notifications`      | `notifications:write` | Clears the own history (204)                                                                       |

The endpoints serve the signed-in account only: console sessions and personal access tokens with the scopes above; the static API key has no account and gets `403`. Stored problem events carry `resolveKey` and `resolvedAt` (see [Resolution](#resolution)). Every change is pushed as `notificationState` (`{ action: 'read' | 'read_all' | 'removed' | 'cleared' | 'resolved', ids? }`) to all sockets of the user, so other tabs and devices follow at once.

| Variable                             | Default | Description                                                                  |
| ------------------------------------ | ------- | ---------------------------------------------------------------------------- |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | `30`    | Days a stored notification is kept (cleanup every 6 hours)                   |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | `500`   | Stored notifications per user; the oldest are dropped when a new one arrives |

## Resolution

Problem events do not stay a current problem once their cause is gone. When the matching "back to normal" event arrives, the stored problem notifications of the same target are marked **resolved** (and read) for all their recipients; open tabs follow at once (`notificationState` with action `resolved`). The notification center shows resolved entries muted with a **Resolved** badge; the "back to normal" event itself appears as usual.

| Problem                                                   | Resolved by                                                                                     |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `antivirus_threat.detected`                               | No open findings remain on the service (findings handled, or a clean full scan)                 |
| `subscription.service.suspended`                          | `subscription.service.unsuspended` of the same service                                          |
| `subscription.provision_failed`                           | `subscription.provisioned` of the same subscription                                             |
| `subscription.config_change_failed`                       | `subscription.config_changed` of the same subscription                                          |
| `addon.provision_failed`                                  | `addon.activated` of the same add-on and subscription                                           |
| `payment.failed`                                          | `payment.succeeded` of the same invoice                                                         |
| `customer_dns_account.verification_failed`                | `customer_dns_account.verified` of the same account                                             |
| `customer_cloud_account.locked`                           | `customer_cloud_account.unlocked` of the same account                                           |
| `customer_dns_account.locked`                             | `customer_dns_account.unlocked` of the same account                                             |
| `subscription.service.deletion_failed`                    | `subscription.service.deletion_resolved` of the same service                                    |
| `node_agent.offline`                                      | `node_agent.online` of the same node agent                                                      |
| `system_update.failed`                                    | A later finished task of the same action and service (an install does not end a failed upgrade) |
| Add-on notices with severity warning or error (see below) | The add-on reports the condition as over for the same service                                   |

A problem that is stored only after its cause was already reported as gone (both events arrive almost at once) is stored resolved right away. The threat condition follows the scan results the server reports: a clean full scan ends it.

Conditions without an own "back to normal" event send a short recovery notice (success) when they end: "No open threats remain on this server.", "The resident virus scanner (clamd) is running again.", "The virus signatures are up to date again.", "No security updates are pending anymore." and "The server no longer needs a reboot.". Nothing is sent when no problem notification was open.

While a condition lasts, admins and managers also find the affected services among the to-dos of the [Action Center](./action-center.md) (open threats, stopped virus scanner, outdated signatures, reboot required, security updates pending, Interconnect links down); these entries disappear on their own once the condition is over.

## Add-on notices

Add-ons and providers report findings without choosing recipients. The integrated add-ons send these notices when a state changes:

| Code                                      | Shown as | When                                                                          |
| ----------------------------------------- | -------- | ----------------------------------------------------------------------------- |
| `update_manager.security_updates_pending` | Warning  | Security updates became available (with their number)                         |
| `update_manager.reboot_required`          | Warning  | The server needs a reboot after updates                                       |
| `antivirus.daemon_inactive`               | Error    | The ClamAV daemon stopped (daemon mode)                                       |
| `antivirus.signatures_outdated`           | Warning  | The virus signatures are older than 3 days                                    |
| `interconnect.join_failed`                | Error    | The server could not join its Interconnect network                            |
| `interconnect.link_down`                  | Warning  | An Interconnect link of the server went down (ends when all its links are up) |
| `interconnect.wireguard_unavailable`      | Warning  | WireGuard is not available on the server (kernel module, e.g. RHEL-84185)     |

Modules of [dynamic provider plugins](./dynamic-provider-plugins.md) (add-on, provider, integrated stack and script modules) receive an optional `notify` sink in their lifecycle, job, meter and metrics contexts; first-party contributors inject `BillingNotificationSink`:

```typescript
context.notify?.({
  code: 'backup.failed', // <module key with "_" for "-">.<code>
  severity: 'danger', // success | info | warning | danger
  params: { attempts: 3 }, // primitives only
  subscriptionId, // or itemId: the core resolves the customer
  defaultMessage: { en: 'The nightly backup failed.', de: 'Die nächtliche Sicherung ist fehlgeschlagen.' },
});
```

The core resolves the recipients from the subscription or item (notices without a target go to admins and managers), limits notices to 20 per minute per module and item, and publishes each delivered notice as the webhook event `addon.notice` too. The console shows the plain-text default message in the user's language; texts are never rendered as HTML.

Warning and error notices stay a current problem until the module reports the condition as over with the same code and target. The sink offers `resolve` for that (optional on the type: check for it):

```typescript
context.notify?.resolve?.({
  code: 'backup.failed', // the code of the original notice
  subscriptionId, // or itemId: the same target as the notice
  recovery: { defaultMessage: { en: 'The nightly backup ran again.', de: 'Die nächtliche Sicherung lief wieder.' } },
});
```

Open notices of that code and target turn resolved for all recipients, and the webhook event `addon.notice_resolved` is published. With `recovery`, a success notice `<code>.resolved` (for example `backup.failed.resolved`) goes to the same recipients as well. Both happen only when a notice was open. The integrated add-ons resolve their notices this way (`antivirus.daemon_inactive`, `antivirus.signatures_outdated`, `update_manager.security_updates_pending`, `update_manager.reboot_required`).

Notices of Containers and Network:

| Notice                                                                                                                                                               | Severity |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `container_manager.swarm_started`, `container_manager.swarm_recovered`                                                                                               | Success  |
| `container_manager.swarm_node_problem`, `container_manager.swarm_stack_failed`, `container_manager.swarm_majority_at_risk`, `container_manager.swarm_volume_waiting` | Warning  |
| `container_manager.swarm_unreachable`, `container_manager.swarm_volume_missing`, `container_manager.swarm_volume_outdated`                                           | Error    |
| `network_manager.ips_inactive`                                                                                                                                       | Error    |
| `network_manager.ips_setup_failed`, `network_manager.preset_failed`                                                                                                  | Warning  |

All but the first are followed by a recovery notice (`<code>.resolved`). Messages of [Alerts](./alerts.md) do not use the notification routing of the customer: they go to the alert channels.
