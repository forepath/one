<!-- nav: Background Jobs -->

# Background Jobs (BullMQ)

Background work for **backend billing manager** runs through **Valkey + BullMQ** instead of in-process `setInterval` loops in the API container.

## Architecture

| Role                                 | `QUEUE_ROLE` | HTTP API | Registers repeatable coordinators | Processes unit jobs |
| ------------------------------------ | ------------ | -------- | --------------------------------- | ------------------- |
| API (default in compose API service) | `api`        | Yes      | No                                | No                  |
| Scheduler                            | `scheduler`  | No       | Yes                               | No                  |
| Worker                               | `worker`     | No       | No                                | Yes                 |
| Local all-in-one                     | `all`        | Yes      | Yes                               | Yes                 |

The billing stack has its own **Valkey** service in Docker Compose. Workers and schedulers use the **same environment variables** as the API (database, Stripe, scheduler intervals, provisioning tokens, etc.). **Database migrations** run only on containers with `QUEUE_ROLE=api` or `QUEUE_ROLE=all`.

### Startup order

1. Start **Valkey** and **Postgres** (and Mailhog or production SMTP).
2. Start the **API** container (`QUEUE_ROLE=api`) and wait until it is healthy so migrations have run.
3. Start **scheduler** and **worker** containers (`depends_on` with `service_healthy` on the API service in the provided compose file).

Workers and schedulers assume the API has already applied schema migrations. Running workers before the API in a fresh environment can cause query errors until migrations complete.

## Job Registry

Job registration (queue names, repeatable intervals, job names) lives in:

`apps/decabill/backend-billing-manager/src/queue/job-registry.ts`

### Queue

- **Queue name:** `billing` (`BILLING_QUEUE_NAME`)
- **Add-on jobs:** `billing-contributors` (`CONTRIBUTOR_COLLECT_QUEUE_NAME`), with its own worker and a fixed concurrency of 10. Each add-on has its own unit job per tenant: its jobs run one after the other, different add-ons run in parallel. An add-on that waits for a server that does not answer holds up neither the other add-ons nor billing.
- **Alert messages:** `billing-alerts` (`ALERT_DELIVERY_QUEUE_NAME`), with its own worker and a fixed concurrency of 5, because receivers belong to customers and may answer slowly. At most two requests of one customer run at the same time.

### Coordinator jobs (repeatable)

Registered by the scheduler from `getBillingRepeatableJobs()`:

| Coordinator job name                      | Env interval variable                           | Default interval |
| ----------------------------------------- | ----------------------------------------------- | ---------------- |
| `subscription-billing.coordinator`        | `BILLING_SCHEDULER_INTERVAL`                    | 60s              |
| `subscription-expiration.coordinator`     | `EXPIRATION_SCHEDULER_INTERVAL`                 | 60s              |
| `subscription-withdrawal.coordinator`     | `WITHDRAWAL_SCHEDULER_INTERVAL`                 | 60s              |
| `subscription-instant-cancel.coordinator` | `INSTANT_CANCEL_SCHEDULER_INTERVAL`             | 60s              |
| `subscription-provisioning.coordinator`   | `PROVISIONING_SCHEDULER_INTERVAL`               | 30s              |
| `subscription-config-change.coordinator`  | `CONFIG_CHANGE_SCHEDULER_INTERVAL`              | 30s              |
| `script-payload-cleanup.coordinator`      | `SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL`     | 5m               |
| `node-agent-maintenance.coordinator`      | `NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL`     | 1m               |
| `server-teardown-retry.coordinator`       | `SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL`      | 60s              |
| `invoice-overdue.coordinator`             | `INVOICE_OVERDUE_SCHEDULER_INTERVAL`            | 24h              |
| `dunning.coordinator`                     | `DUNNING_SCHEDULER_INTERVAL`                    | 1h               |
| `invoice-auto-payment.coordinator`        | `INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL`       | 60s              |
| `open-position-invoice.coordinator`       | `OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL`      | 24h              |
| `renewal-reminder.coordinator`            | `REMINDER_SCHEDULER_INTERVAL`                   | 1h               |
| `subscription-item-update.coordinator`    | `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL`        | 24h              |
| `backorder-retry.coordinator`             | `BACKORDER_RETRY_INTERVAL_MS`                   | 60s              |
| `spooler.coordinator`                     | `SPOOLER_COORDINATOR_INTERVAL`                  | 60s              |
| `document-reminders.coordinator`          | `DOCUMENT_REMINDERS_SCHEDULER_INTERVAL`         | 1h               |
| `document-expiration.coordinator`         | `DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL`        | 15m              |
| `document-completion.coordinator`         | `DOCUMENT_COMPLETION_RETRY_INTERVAL`            | 5m               |
| `datev-export.coordinator`                | `BILLING_DATEV_EXPORT_CRON` (cron)              | 1st of month     |
| `price-recalc.coordinator`                | `BILLING_PRICE_RECALC_CRON` (cron)              | daily 00:00      |
| `update-check`                            | `UPDATE_CHECK_CRON` (cron)                      | daily 00:00      |
| `search-reindex.coordinator`              | `SEARCH_REINDEX_INTERVAL`                       | 15m              |
| `accounting-catch-up.coordinator`         | `BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS`       | 15m              |
| `accounting-fx-rates.coordinator`         | `BILLING_ACCOUNTING_FX_CRON` (cron)             | weekdays 16:30   |
| `accounting-processor-sync.coordinator`   | `BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON` (cron) | hourly :15       |
| `cost-center-catch-up.coordinator`        | `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS`      | 5m               |
| `cost-center-allocation.coordinator`      | `BILLING_COST_CENTER_ALLOCATION_CRON` (cron)    | 5th, 03:30       |
| `vehicle-reminders.coordinator`           | `BILLING_VEHICLE_REMINDERS_CRON` (cron)         | daily 06:15      |

The accounting coordinators are registered only when `BILLING_ACCOUNTING_ENABLED=true` (and are removed from Valkey when it is switched off); they additionally do nothing while the accounting prerequisites are missing. See [Accounting](../features/accounting.md). Exception: `accounting-fx-rates.coordinator` is always registered, because reports convert foreign-currency documents without accounting too. It fetches the ECB rates only when a tenant uses accounting or a functional currency other than EUR, or a document in another currency than EUR exists (EUR-only installations make no outbound call). The first fetch (no ECB rate stored yet) reads the 90-day history feed once, so recent documents can be converted at once. Rates can also be set or fetched on the console page _Exchange rates_ (see [Accounting: exchange rates without accounting](../features/accounting.md#exchange-rates-without-accounting)). The cost center coordinators are always registered: the catch-up books documents onto cost centers, the allocation coordinator runs the active allocation keys for the previous month of tenants with `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN=true` (see [Cost accounting](../features/cost-accounting.md)). The vehicle reminders coordinator is always registered: it sends the fleet due / overdue webhooks (maintenance, licence checks) once per due date and deletes recorded positions without a trip after `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (see [Vehicles and logbook](../features/vehicles.md)). The DATEV coordinator is registered only when `BILLING_DATEV_EXPORT_ENABLED=true`. The invoice-overdue coordinator also marks supplier invoices overdue. The price-recalc coordinator is registered only when `BILLING_PRICE_RECALC_ENABLED=true` (default true). See [Automatic daily price recalculation](../features/automatic-price-recalculation.md).

The `update-check` job fetches the latest GitHub release for application update reporting (timezone `UPDATE_CHECK_TIMEZONE`, default `Europe/Berlin`). See [Application updates](../features/application-updates.md).

The `search-reindex` coordinator fans out per-entity `search-reindex.unit` jobs to backfill OpenSearch after upgrades. Live CUD also writes indexes; `search-index-sync.unit` retries failed live syncs. See [Search indexes](../features/search-indexes.md).

Coordinator job IDs use dot separators (for example `coordinator.subscription-billing`) via `buildCoordinatorJobId`.

### Unit jobs (worker-processed)

Coordinators fan out unit jobs such as:

- `subscription-billing.unit`
- `subscription-expiration.unit`
- `subscription-withdrawal.unit`
- `subscription-instant-cancel.unit`
- `subscription-provisioning.unit`
- `subscription-config-change.unit`
- `invoice-overdue.unit`
- `dunning.unit`: one invoice (`dunning:invoice.{tenantId}.{invoiceId}`): opens or closes its dunning case, refreshes the accrued interest, issues due notices (automatic mode), hands it over to collection (automatic collection mode) and applies or lifts service suspensions. The coordinator enqueues every invoice with dunning relevance per tenant (pages of `DUNNING_SCHEDULER_BATCH_SIZE`); payments on dunned invoices enqueue the invoice right away (see [Dunning and collection](../features/dunning.md))
- `invoice-auto-payment.unit`
- `open-position-invoice.unit`
- `renewal-reminder.unit`
- `subscription-item-update.unit`
- `backorder-retry.unit`
- `price-recalc.unit` (when `BILLING_PRICE_RECALC_ENABLED=true`)
- `plan-price-migrate.unit` (enqueued from admin plan update when `migrateExistingSubscriptions` is true and commercial pricing fields change)
- Admin bill-now coordinator and unit jobs (`AdminBillNowJobName`)
- `datev-export.coordinator` and `datev-export.unit` (when `BILLING_DATEV_EXPORT_ENABLED=true`)
- `webhook-deliver`: outbound webhook notification delivery
- `email-deliver`: transactional email delivery (Handlebars + nodemailer)
- `search-reindex.unit` / `search-index-sync.unit`: OpenSearch index backfill and live sync retries
- `spooler.unit`: one spool job (document send or printout), enqueued when the job is created (one queue entry per spool job), 3 attempts with exponential backoff (see [Spooler](../features/spooler.md))
- `document-reminders.unit`, `document-expiration.unit`, `document-completion.unit`: one signable document each (reminders of the active signing tier, expiry, retried completion of a document stuck in `completing`), see [Documents and e-signatures](../features/documents-and-signatures.md)

BullMQ `jobId` values prevent duplicate active work for the same entity. Custom job IDs use `.` separators and only allowed characters (alphanumeric, `.`, `-`, `_`, `~`).

Admin bill-now unit job IDs are scoped per request (`admin-bill-now:user.{tenantId}.{userId}.{requestId}`) so manual billing is not blocked by an existing scheduled `open-position-invoice:user.{tenantId}.{userId}` job record.

DATEV unit job IDs:

- Per-tenant: `datev-export.tenant.{tenantId}.{year}-{month}`
- Unified: `datev-export.unified.{year}-{month}`

## Valkey (or Redis) and Queue Environment Variables

The bundled Compose stacks run **[Valkey](https://valkey.io)**, the open-source, Redis-compatible in-memory store. Valkey and Redis (7.2+) are interchangeable here. Configure the connection with the `VALKEY_*` variables or the legacy `REDIS_*` names. When both are set, the family matching `CACHE_CLIENT` wins (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`) and the other one is the fallback.

| Variable                    | Purpose                                                                                                              | Default (local compose)   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `VALKEY_HOST`               | Valkey hostname                                                                                                      | `valkey` in compose       |
| `VALKEY_PORT`               | Valkey port inside network                                                                                           | `6379`                    |
| `VALKEY_HOST_PORT`          | Host port mapping in compose                                                                                         | `6380`                    |
| `VALKEY_PASSWORD`           | Optional password                                                                                                    | empty                     |
| `VALKEY_DB`                 | Valkey database index                                                                                                | `0`                       |
| `VALKEY_KEY_PREFIX`         | Key namespace                                                                                                        | `decabill-billing`        |
| `CACHE_CLIENT`              | Client library for all Valkey connections (BullMQ queues, caches, update state): `glide` (Valkey GLIDE) or `ioredis` | `glide`                   |
| `QUEUE_ROLE`                | `api`, `scheduler`, `worker`, or `all`                                                                               | `api` in API container    |
| `QUEUE_WORKER_CONCURRENCY`  | Default worker concurrency                                                                                           | `5`                       |
| `QUEUE_BULL_BOARD_ENABLED`  | Mount Bull Board UI on API / `all` only                                                                              | `true` on API in compose  |
| `QUEUE_BULL_BOARD_PATH`     | Bull Board route                                                                                                     | `/admin/queues`           |
| `QUEUE_BULL_BOARD_USERNAME` | HTTP Basic username                                                                                                  | `admin`                   |
| `QUEUE_BULL_BOARD_PASSWORD` | HTTP Basic password (required)                                                                                       | `bullmq` in local compose |

Scheduler interval variables (`BILLING_SCHEDULER_INTERVAL`, `EXPIRATION_SCHEDULER_INTERVAL`, `CONFIG_CHANGE_SCHEDULER_INTERVAL`, etc.) control **coordinator repeat** intervals in BullMQ. Config-change reclaim uses `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` (not an interval), see [Subscription Config Change](../features/subscription-config-change.md#operations).

## Docker Compose

`apps/decabill/backend-billing-manager/docker-compose.yaml` defines:

- `valkey` (host port **6380** by default)
- `backend-billing-manager` (API, `QUEUE_ROLE=api`, port **3200**)
- `backend-billing-manager-scheduler` (`QUEUE_ROLE=scheduler`)
- `backend-billing-manager-worker` (`QUEUE_ROLE=worker`)

Billing Valkey is published on host port **6380** so it can run alongside other Valkey instances on **6379**.

## Bull Board

When enabled on the API container (`QUEUE_BULL_BOARD_ENABLED=true`, default in local compose):

- URL: **`http://localhost:3200/admin/queues`** (billing API port **3200**)
- Path is **not** under the Nest global `/api` prefix
- HTTP Basic authentication: `QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`
- Local compose defaults: `admin` / `bullmq`; override in production

Startup fails in production if the board is enabled without a password.

Completed and failed jobs are **not auto-removed** (`removeOnComplete: false`, `removeOnFail: false`) so run history remains visible. Treat the **last three runs** and **48 hours** as minimum retention before manual cleanup.

Unit jobs use a **stable jobId** as an in-flight lock: enqueue is skipped while a job with that id is waiting or active. Before add, `enqueueUnitJob` removes a completed or failed record with the same id and enqueues the next run. BullMQ 5 treats a second add with that id as a successful no-op, so coordinators (for example `contributor-collect`) would otherwise stay stuck behind Bull Board retention.

Bull Board routes bypass the API origin allowlist and HybridAuthGuard so dashboard actions (retry, delete, clean) work with browser Basic auth.

Worker and scheduler containers set `QUEUE_BULL_BOARD_ENABLED=false` so they do not start an HTTP server solely for Bull Board.

## Tenant Context in Jobs

Unit jobs resolve `tenant_id` from job payload data so multi-tenant billing runs stay scoped. See `resolve-billing-job-tenant-id.ts` in the billing manager queue module.

## Related documentation

- **[Environment Configuration](./environment-configuration.md)** Valkey and scheduler variables
- **[Local Development](./local-development.md)** `QUEUE_ROLE=all` locally
- **[Docker Deployment](./docker-deployment.md)** Compose services
- **[Multi-tenancy](../features/multi-tenancy.md)** `X-Tenant` and `TENANTS`

---

_For production queue hardening, see [Production Checklist](./production-checklist.md)._
