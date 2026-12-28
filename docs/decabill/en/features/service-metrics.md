<!-- nav: Service metrics -->

# Service metrics

Standard charts of a service (CPU, network, disk, add-on values), shown in the **Monitoring** section of the service's **Details** tab. Charts come from the provisioning provider and from active add-ons, in one common format.

## Overview

| Source                | Delivered by                                                    | Data                                      |
| --------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| Provisioning provider | `getServerMetrics` on the provider module (read live)           | Provider API (all built-in providers)     |
| Add-on, `module` type | `getMetrics` on the `BillingAddonModule`                        | Whatever the module stores or reads       |
| Add-on, script type   | Optional **metrics script** of the catalog add-on, run over SSH | Samples in `billing_addon_metric_samples` |

Each source shows up as its own group with a title. A source that fails or times out is reported as unavailable; the other sources still render. Customers see a generic message, admins see the error. A source that has no samples yet shows its charts empty over the selected range, so it is visible which values will be reported.

The range selector offers **1 hour**, **24 hours**, **7 days** and **30 days** (default 24 hours). The same selector heads the **Monitoring** panel of a container in the Containers add-on.

## API

| Audience | Path                                                                              | PAT scope             |
| -------- | --------------------------------------------------------------------------------- | --------------------- |
| Customer | `GET /subscriptions/{subscriptionId}/items/{itemId}/metrics?range=`               | `subscriptions:read`  |
| Admin    | `GET /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/metrics?range=` | `subscriptions:admin` |

`range` is `1h`, `24h`, `7d` or `30d` (default `24h`); any other value returns `400`. Customers can only read their own services, and only while the subscription is live and not suspended. Admins can read every service.

The response lists `sources`, each with `sourceType` (`provider` | `addon`), `sourceKey`, `title`, `status` (`ok` | `unavailable`), an optional `reason` and its `charts`.

## Chart format

```json
{
  "key": "cpu",
  "title": "CPU",
  "unit": "percent",
  "series": [{ "key": "cpu", "label": "CPU", "points": [[1765710000000, 3.2]] }]
}
```

- `unit`: `percent`, `bytes`, `bytes_per_second`, `ops_per_second`, `packets_per_second`, `count`, `load` or `seconds`
- `points`: `[epoch milliseconds, value]`
- Decabill sanitises every source: at most 12 charts per source and 8 series per chart, keys `[a-z0-9._-]`, finite values only, points clamped to the requested window and thinned to at most 360

The step of a query is `max(60 s, window / 180)`.

## Provider standard set

Provider results are cached for 60 seconds per server and range; a call times out after 20 seconds.

| Chart                         | Hetzner            | DigitalOcean             | Vultr                             | Akamai (Linode)    | AWS, Azure         | dataforest         |
| ----------------------------- | ------------------ | ------------------------ | --------------------------------- | ------------------ | ------------------ | ------------------ |
| CPU                           | yes                | yes                      | no                                | yes                | yes                | yes                |
| Network traffic               | inbound / outbound | inbound / outbound       | inbound / outbound (daily totals) | inbound / outbound | inbound / outbound | inbound / outbound |
| Network packets               | inbound / outbound | no                       | no                                | no                 | no                 | no                 |
| Disk throughput               | read / write       | read / write             | no                                | no                 | read / write       | read / write       |
| Disk operations               | read / write       | no                       | no                                | total              | no                 | no                 |
| Memory (%)                    | no                 | yes (DigitalOcean agent) | no                                | no                 | no                 | yes                |
| Disk usage (% of `/`)         | no                 | yes (DigitalOcean agent) | no                                | no                 | no                 | no                 |
| Load average (1 / 5 / 15 min) | no                 | yes (DigitalOcean agent) | no                                | no                 | no                 | no                 |

Vultr only reports the transfer volume per day through its API. The charts of Akamai (Linode) reach back 24 hours.

Charts without data are left out. Without any data yet, all of them are returned with empty `points`, and the console draws them as empty charts.

### Provider hook

A provisioning provider module (`DYNAMIC_BILLING_PROVIDER_MODULES`) may implement:

```ts
getServerMetrics?(serverId: string, query: MetricQuery, credentials?: ProviderCredentials): Promise<MetricChart[]>;
```

`MetricQuery` carries `range`, `from`, `to` and `stepSeconds`. Providers without the hook show no provider group.

## Add-on metrics

### Module add-ons

A `BillingAddonModule` may implement `getMetrics(ctx, query)`, where `ctx` is the lifecycle context plus `subscriptionItemId`. The Containers add-on does not use it: its per-container charts stay in the Containers tab.

### Script add-ons

A catalog add-on of type `script` may carry a **metrics script** (`metricsScriptTemplate`, at most 64 KiB) in **Administration → Add-ons**. Config variables are interpolated as in the provisioning script.

The `addon-metrics-collect.coordinator` job runs the script on each active, provisioned and not suspended server of the add-on, over SSH as `root` (30 second timeout, at most 200 add-ons per tenant and run). The script prints one JSON object to stdout:

```json
{
  "charts": [
    {
      "key": "requests",
      "title": "Requests",
      "unit": "count",
      "series": [{ "key": "total", "label": "Total", "value": 42 }]
    }
  ]
}
```

Each `value` becomes one sample at the collection time. A non-zero exit code or invalid output stores nothing. Samples older than the retention are deleted on every run.

## Node agent metrics

Services with an enrolled [node agent](./node-agent.md) get the source **Node agent**: CPU, memory, disk usage of `/`, load average and network throughput, reported by the agent every `BILLING_NODE_AGENT_METRICS_SECONDS` and kept for `BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` (default 30). Metrics scripts of script add-ons run through the agent when it is connected and over SSH otherwise.

## Settings

| Setting                                  | Default  | Purpose                                        |
| ---------------------------------------- | -------- | ---------------------------------------------- |
| `BILLING_ADDON_METRICS_COLLECT_INTERVAL` | `300000` | How often metrics scripts run                  |
| `BILLING_ADDON_METRICS_RETENTION_DAYS`   | `30`     | Retention of add-on metric samples (`1`–`365`) |

Both are under **Administration → Settings → Background jobs**.

## Related documentation

- **[Service details](./service-details.md)** Details tab and other tabs
- **[Addons](./addons.md)** Implementation types and scripts
- **[Containers](./container-manager.md)** Container usage history
- **[Dynamic provider plugins](./dynamic-provider-plugins.md)** Provider and add-on modules
