<!-- nav: Service Details -->

# Service details

Customer and admin views for a provisioned subscription item (cloud service instance), including live status, displayable server metadata, optional rename, suspension, usage-meter history charts, and contributor-registered tabs from addons, integrated stacks, and scripts (for example Containers).

## Routes

| Audience | Path                                                                     |
| -------- | ------------------------------------------------------------------------ |
| Customer | `/subscriptions/{subscriptionId}/services/{itemId}`                      |
| Customer | `/subscriptions/{subscriptionId}/services/{itemId}/{tab}`                |
| Admin    | `/administration/subscriptions/{subscriptionId}/services/{itemId}`       |
| Admin    | `/administration/subscriptions/{subscriptionId}/services/{itemId}/{tab}` |

Empty tab path redirects to `details`. Valid `:tab` values come from the item detail `tabs[].id` (built-in `details` plus addon-registered ids such as `domain`, `container-manager`, `dns-manager`, `antivirus`, `update-manager`, `network-manager`, `interconnect`, `application-store`, `backups` or `alert-manager`). Unknown tabs fall back to `details`.

Customer deep links also come from the dashboard cloud-instances lane. Admin entry is from the Subscriptions list (`/administration/subscriptions`) nested services subsection; the admin dashboard does not link to individual services. Live provisioned items remain open while removal is only planned (`pending_cancel`, `pending_withdrawal`, `pending_instant_cancel`, and other non-terminal live statuses). Items on **canceled** subscriptions, failed items, and active items without a live provider show as **Removed** (or **Removing** while teardown is queued but the provider reference still exists) and **cannot** open this page once the instance is gone (UI hides the action; API returns 404). The customer dashboard keeps listing the same live instances until deprovisioned.

## Display name

Every service can carry an alias (`displayName`, stored in `billing_subscription_items.display_name`).

- Without an alias a service is shown with its plan name; domain services with their domain (`defaultName`).
- With an alias, the alias comes first and the plan name (or domain) follows below it in smaller type: in the sidebar, on the dashboard, in the subscription lists and on the service page. The subscription search finds aliases too.
- Up to 255 characters. Line breaks and control characters are refused.
- Services can be named as soon as they exist, also while they are set up or after a failed setup. Ended services keep their last name.
- Customers name their own services (`subscriptions:write`), but not while a service is suspended. Admins and managers can name every service of the tenant.
- The alias never appears on invoices, offers or contracts and does **not** change the subscription reference (`SUB-*`).
- Each change publishes the webhook `subscription.service.renamed` and an audit log entry.

### API

Customer: `POST /subscriptions/{subscriptionId}/items/{itemId}/display-name`

Admin: `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/display-name` (`subscriptions:admin`)

```json
{ "displayName": "Prod API" }
```

Send `null` or an empty/whitespace string to clear the override.

### UI

On the service page, the pencil next to the title (or a click on the title) turns it into an input; leaving the input saves. The trashcan removes the name right away, and leaving the input empty does the same: the default name is shown again. In the lists, **Rename** in the row menu of a service opens a dialog (customers and admins).

## Services in the sidebar

Below the fixed pages, the customer sidebar lists the customer's **Services** and, below them, all **Modules** (the add-on areas that also appear in the dashboard's Modules tab). Empty sections are hidden, and administration mode does not show them.

- Up to five services are visible at a time, sorted by name. With more than five, previous and next buttons with the position (`2 / 4`) appear below them. The list opens on the page of the open service, otherwise on the page shown last.
- Each entry shows the name, below an alias the plan or domain, and an icon for the state: running, stopped, being set up, failed or suspended.
- The sidebar uses one small request, `GET /subscriptions/services` (`subscriptions:read`), with the last known states from the database. States older than five minutes are refreshed in the background, only for the services shown.

## Detail API

Customer: `GET /subscriptions/{subscriptionId}/items/{itemId}` returns the item plus:

- displayable `serverInfo` (IPs, hostname/FQDN, status, metadata)
- `service`, `serviceLabel`, `serviceCapabilities` — the item's provisioning service (stack key, `custom` or `none`), the display name of its integrated stack (the tenant's integrated script name) and the stack's service page features (`consoleLink`); label and capabilities are absent for custom scripts, bare servers and stacks that are no longer loaded
- `tabs` — always includes the built-in Details tab (`id: details`, `order: 0`, `moduleKey: null`, `source: details`); additional tabs come from active module addons, the item's integrated stack, and/or the active script
- `activeAddons` — active/pending subscription addon summaries for the UI
- optional `containerManager` summary (`containerCount`, `healthyCount`, `lastCollectedAt`) when the Containers add-on is active

Detail-eligible only when the parent subscription is still live (`active`, `pending_cancel`, `pending_config_change`, or `pending_backorder`), `provisioningStatus === active`, and a live provider reference exists (`hasProviderReference` on list payloads; the reference value is never returned). When a subscription ends, teardown removes the server and clears the reference (`hasProviderReference: false`); `provisioningStatus` stays `active` because billing and withdrawal refunds use it as "was provisioned".

Admin twins live under `/admin/billing/subscriptions/{subscriptionId}/items/...` (`subscriptions:admin`) and do not require subscription ownership.

Item payloads (list and detail) carry `suspended`, `suspendedAt` and `suspensionCause` (see [Suspension](#suspension)); the admin detail adds `suspension` with `suspensionSource`, `suspensionReason` and `suspensionSupported`.

## Suspension

Admins can suspend a deployed service, independent of dunning (for example for abuse), and [dunning](./dunning.md#order-block-and-service-suspension) suspends the services of customers whose invoices reach `DUNNING_SUSPENSION_THRESHOLD`. A suspended service is powered off and closed to the customer; admins keep full access.

### API

| Endpoint                                                                              | Body                                                   | Scope                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------- |
| `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/suspend`   | `{ "reason"?: string }` (max 500 characters, internal) | `subscriptions:admin` |
| `POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/unsuspend` | none                                                   | `subscriptions:admin` |

Both return `{ itemId, suspended, providerApplied }`; `providerApplied` is `false` when nothing changed at the provider. Only deployed items (`provisioningStatus: active`) of live subscriptions can be suspended; suspending an item that is already suspended by an admin is refused (400). Suspending a service that dunning suspended turns it into an admin suspension (it stays off and is no longer lifted automatically). Unsuspend lifts any suspension, also on subscriptions that are no longer live (then without calling the provider).

### Provider hooks

The provider's optional `suspendServer` / `unsuspendServer` hooks do the work at the provider (see [Dynamic provider plugins](./dynamic-provider-plugins.md)). The built-in providers power the server off on suspend and remember whether it was running (`suspension_state`); on unsuspend they power it on again only if it was running before, so a server the customer had stopped stays stopped. If the provider call fails, the suspension (or unsuspension) is refused with the provider's error and nothing changes. Providers without the hooks get a Decabill-only suspension: customer actions are blocked, the service keeps running (`suspensionSupported: false` on the admin detail).

### What a suspension blocks

- Customers see the service as suspended with its cause: `suspensionCause` is `payment` (dunning) or `administrative` (admin); the admin's reason text is never shown to them.
- Every customer service action is rejected with 403 ("This service is suspended. Please contact support."): power actions (start, stop, restart), rename, revealing the SSH key, Containers, DNS, Antivirus, Updates, Network, Interconnect, Application Store, Backups, Alerts, and on the whole subscription resuming a scheduled cancellation and configuration changes. Cancelling and withdrawing stay possible: they are contract rights (cancellation button, statutory withdrawal), not service actions.
- Admins keep full access through the admin routes (power, rename, Containers, DNS, Antivirus, Updates, Network, Interconnect, Application Store, Backups, Alerts, cancel).
- Background jobs that reach the server over SSH (integrated stack updates, Containers, Antivirus, Updates and Network collection) skip suspended services. Interconnect keeps the mesh links of a suspended service up and marks its members `unreachable` until the suspension is lifted.

### Sources and lifting

| Source    | Set by                                                           | Lifted                                                                                                                       |
| --------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `admin`   | An admin (`actions/suspend`)                                     | Only by an admin (`actions/unsuspend`)                                                                                       |
| `dunning` | The dunning job once an invoice reaches the suspension threshold | Automatically once no open dunning case of the customer reaches the threshold (paid, written off, withdrawn), or by an admin |

Suspended services are listed in the action center (`decabill.subscriptions.services_suspended`). Webhook events `subscription.service.suspended` / `subscription.service.unsuspended`; audit log processes `subscription.service.suspend` / `subscription.service.unsuspend`.

## Tabs and extension registry

Three contributor kinds can register service-detail tabs:

| Source               | Registration                                                                                                             | When applied                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| **Addon**            | `BillingAddonModule.serviceTabs` (builtins / `DYNAMIC_ADDON_MODULES`)                                                    | Subscription addon is `active` and `implementationType === module` |
| **Integrated stack** | `IntegratedStackModule.serviceTabs` (first-party contributor Nest modules / `DYNAMIC_INTEGRATED_STACK_MODULES`)          | Item `configSnapshot.service` is an integrated stack id            |
| **Script**           | Config entity `serviceTabs` jsonb **and/or** `ScriptModule.serviceTabs` (`DYNAMIC_SCRIPT_MODULES` keyed by config `key`) | Item service is `custom` and `scriptId` resolves                   |

Each tab carries `id`, `label`, `order`, `moduleKey` (contributor key), and `source` (`details` \| `addon` \| `integrated` \| `script`). Duplicate tab ids are skipped (first wins). Optional `isVisible` hooks apply for code modules only.

Frontend mapping:

- Route param `:tab` selects the active tab
- Built-in Details content is always available
- Extension tabs resolve through `SERVICE_DETAIL_TAB_REGISTRY`, merged from compile-time `FIRST_PARTY_CONTRIBUTOR_UI_MODULES` (`tabComponents`); unknown registered tabs without a UI component show an unavailable message
- Contributor tab labels use the API `tab.label` (only the built-in `details` tab is i18n in the host)
- Extra Angular `routes.customer` / `routes.admin` and `navItems` from those modules are spread into the console shell (Containers and first-party stacks ship none; service detail `/:tab` already exists)
- There is no runtime `DYNAMIC_FRONTEND_*` (this repo has no Module Federation)

### Monitoring

The Details tab ends with a **Monitoring** section: standard charts from the provisioning provider and from active add-ons, with a 1 hour / 24 hours / 7 days / 30 days range selector. See [Service metrics](./service-metrics.md).

### Containers tab

When the `container-manager` module addon is active, the detail page exposes tab `container-manager` (order `100`, `source: addon`). That tab loads Docker containers and networks via on-demand SSH REST, and stats history from persisted worker samples (see [Containers](./container-manager.md)).

### Domain tab

Services of domain plans have no server: the tab `domain` (order `10`, `source: addon`) replaces the server details and shows status, expiry, registrar, contacts and settings of the domain. Server actions, metrics and the server card are hidden. See [Domains](./domains.md).

### DNS tab

When the `dns-manager` module addon is active, the detail page exposes tab `dns-manager` (label `DNS`, order `110`, `source: addon`). It lists the zones and subdomains granted to the service, lets customers claim subdomains, add own domains (when allowed) and manage records; admins additionally grant zones, switch access and remove grants. For suspended services the tab is closed to customers (403); admins keep access. See [DNS](./dns-manager.md).

### Interconnect tab

When the `interconnect` module addon is active, the detail page exposes tab `interconnect` (label `Interconnect`, order `150`, `source: addon`). It shows the Interconnect tooling, the readiness of the required Network add-on (**Waiting for the Network add-on** while it installs), the server's public key, WireGuard and FRR availability, the networks the service is a member of, its links with health and the sync status, with refresh and retry. The networks themselves are managed in the **Networks** area of the sidebar. Customer changes are refused (403) while the service is suspended; admins keep access. See [Interconnect](./interconnect.md).

## Contributor jobs

The same code modules that register `serviceTabs` may also register `jobs` (`ContributorJobDefinition`: slug `key`, `intervalMs` clamped 15s–24h, optional `isEnabled`, `run(ctx)`). Declarative script `serviceTabs` jsonb cannot carry functions — jobs attach only to `BillingAddonModule`, `IntegratedStackModule`, and `ScriptModule`.

`contributor-collect.coordinator` (default every 30s) fans out per-tenant `contributor-collect.unit` jobs. Each unit runs due contributor jobs for that tenant, isolating failures. Run timestamps live in `billing_contributor_job_runs`. See [Dynamic provider plugins](./dynamic-provider-plugins.md).

First-party integrated stacks currently declare no extra tabs; product-specific stack UIs ship as compile-time `ContributorUiModule` entries (empty today) or via `DYNAMIC_INTEGRATED_STACK_MODULES`. Script declarative tabs are stored on the template and editable via the script admin API (see [Scripts](./scripts.md)).

## Meter history

| Audience | Path                                                                            | PAT scope                   |
| -------- | ------------------------------------------------------------------------------- | --------------------------- |
| Customer | `GET /subscriptions/{subscriptionId}/meters/history?from&to&groupBy=day\|month` | ownership + existing scopes |
| Admin    | `GET /admin/billing/subscriptions/{subscriptionId}/meters/history?...`          | `usage:admin`               |

Returns per-meter series using each meter’s catalog aggregator within day/month buckets of `periodEnd`. The Details tab shows them in a **Usage meters** section below Monitoring, one chart per meter, for the last 7 days, 30 days (default) or 12 months (monthly values). Services without meters have no such section. Totals, included usage and the estimated charge are listed with the subscription.

## Realtime

Billing namespace (`/billing`):

- `dashboardStatusUpdate` — live status (includes `displayName`); customer-owned subscriptions only
- `subscribeSubscriptionMeters` / `unsubscribeSubscriptionMeters` — room `subscription:{id}`
- `meterSummaryUpdate` — current meter summaries after usage mutations (includes aggregated, billable, and estimated charge values)

Customers must own the subscription to join the meter room. **ADMIN** sockets may join any tenant subscription after an existence check (no ownership required).

The Containers add-on uses REST polling today; an optional future push on room `subscription:{id}:container-manager` is described in AsyncAPI.

## Notifications

| Event                                                    | When                               |
| -------------------------------------------------------- | ---------------------------------- |
| `subscription.service.renamed`                           | Display name set or cleared        |
| `subscription.service.started` / `stopped` / `restarted` | Power actions                      |
| `subscription.service.suspended` / `unsuspended`         | Suspension set or lifted           |
| `subscription.service.removed`                           | Item deprovisioned during teardown |

## Related

- [Subscriptions](./subscriptions.md)
- [Dunning and collection](./dunning.md)
- [Addons](./addons.md)
- [Containers](./container-manager.md)
- [DNS](./dns-manager.md)
- [Interconnect](./interconnect.md)
- [Usage meters](./usage-meters.md)
- [Billing administration](./billing-administration.md)
