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

Every job has a file of its own that names its queue, schedule, time limit and attempts:

- Jobs: `libs/domains/decabill/backend/feature-billing-manager/src/lib/jobs/*.job.ts`, listed in `billing-jobs.ts`
- Queues: `libs/domains/decabill/backend/feature-billing-manager/src/lib/queue/billing-queue.constants.ts`

### Queues

Kinds of work that must not hold up each other have their own queue. Every worker serves all of them, each with its own number of parallel jobs:

| Queue          | Jobs at the same time per worker | Work                                                                                                         |
| -------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `schedule`     | 3                                | All coordinators, so that no slow job delays a schedule                                                      |
| `emails`       | 5                                | E-mails                                                                                                      |
| `webhooks`     | 10                               | Webhook deliveries                                                                                           |
| `billing`      | 5                                | Recurring charges, invoices, dunning, price changes                                                          |
| `payments`     | 3                                | Payment providers: automatic payments, processor accounts                                                    |
| `services`     | 10                               | Servers of customers: provisioning, configuration changes, updates, teardown                                 |
| `deadlines`    | 3                                | Reminders and expiry of subscriptions, documents and vehicles                                                |
| `output`       | 3                                | Spooler, DATEV exports, completion of signed documents                                                       |
| `accounting`   | 2                                | Postings, exchange rates, cost centers                                                                       |
| `metering`     | 5                                | Metrics of add-ons                                                                                           |
| `maintenance`  | 2                                | Cleanup, search indexes, update check                                                                        |
| `contributors` | 10                               | Jobs of add-ons that talk to servers of customers. The jobs of one add-on and tenant run one after the other |
| `alerts`       | 5                                | Alert messages to receivers of customers. At most two requests of one customer run at the same time          |

- **More or fewer parallel jobs:** `QUEUE_WORKER_CONCURRENCY_<QUEUE>`, with upper-case letters and `_` instead of `-`, for example `QUEUE_WORKER_CONCURRENCY_SERVICES=20`. Without it, the value in the table applies.
- **A worker for certain queues only:** `QUEUE_WORKER_QUEUES=services,contributors`. Together, your workers must cover all queues. An unknown name stops the start.
- **Database connections:** all jobs of a process share `DB_POOL_SIZE` connections (default 20). Raise it with the number of parallel jobs, and keep the sum of all processes below `max_connections` of PostgreSQL.
- **Time limit:** every job has one. A job that exceeds it is cancelled and counts as a failed attempt.
- **Stopped worker:** a job that was running continues on another worker as soon as its lock has expired.

### Update from an older version

Older versions used the queues `billing`, `billing-contributors`, `billing-alerts`. Jobs that still wait there after the update are processed, including delayed jobs and retries. Their schedules are moved to the new queues at the first start of the scheduler. Stop all workers and schedulers of the old version before you start the new one.

### Coordinator jobs (repeatable)

Registered by the scheduler in the queue `schedule`. Each one looks for work and hands it to its own queue:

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
| `addon-metrics-collect.coordinator`       | `BILLING_ADDON_METRICS_COLLECT_INTERVAL`        | 5m               |
| `queue-history-cleanup`                   | `QUEUE_HISTORY_CLEANUP_INTERVAL`                | 1h               |

The accounting coordinators are registered only when `BILLING_ACCOUNTING_ENABLED=true` (and are removed from Valkey when it is switched off); they additionally do nothing while the accounting prerequisites are missing. See [Accounting](../features/accounting.md). Exception: `accounting-fx-rates.coordinator` is always registered, because reports convert foreign-currency documents without accounting too. It fetches the ECB rates only when a tenant uses accounting or a functional currency other than EUR, or a document in another currency than EUR exists (EUR-only installations make no outbound call). The first fetch (no ECB rate stored yet) reads the 90-day history feed once, so recent documents can be converted at once. Rates can also be set or fetched on the console page _Exchange rates_ (see [Accounting: exchange rates without accounting](../features/accounting.md#exchange-rates-without-accounting)). The cost center coordinators are always registered: the catch-up books documents onto cost centers, the allocation coordinator runs the active allocation keys for the previous month of tenants with `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN=true` (see [Cost accounting](../features/cost-accounting.md)). The vehicle reminders coordinator is always registered: it sends the fleet due / overdue webhooks (maintenance, licence checks) once per due date and deletes recorded positions without a trip after `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (see [Vehicles and logbook](../features/vehicles.md)). The DATEV coordinator is registered only when `BILLING_DATEV_EXPORT_ENABLED=true`. The invoice-overdue coordinator also marks supplier invoices overdue. The price-recalc coordinator is registered only when `BILLING_PRICE_RECALC_ENABLED=true` (default true). See [Automatic daily price recalculation](../features/automatic-price-recalculation.md).

The `update-check` job fetches the latest GitHub release for application update reporting (timezone `UPDATE_CHECK_TIMEZONE`, default `Europe/Berlin`). See [Application updates](../features/application-updates.md).

The `search-reindex` coordinator fans out per-entity `search-reindex.unit` jobs to backfill OpenSearch after upgrades. Live CUD also writes indexes; `search-index-sync.unit` retries failed live syncs. See [Search indexes](../features/search-indexes.md).

Coordinator job IDs use dot separators (for example `coordinator.subscription-billing`).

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
- Admin bill-now coordinator and unit jobs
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

| Variable                           | Purpose                                                                                                              | Default (local compose)               |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `VALKEY_HOST`                      | Valkey hostname                                                                                                      | `valkey` in compose                   |
| `VALKEY_PORT`                      | Valkey port inside network                                                                                           | `6379`                                |
| `VALKEY_HOST_PORT`                 | Host port mapping in compose                                                                                         | `6380`                                |
| `VALKEY_PASSWORD`                  | Optional password                                                                                                    | empty                                 |
| `VALKEY_DB`                        | Valkey database index                                                                                                | `0`                                   |
| `VALKEY_KEY_PREFIX`                | Key namespace                                                                                                        | `decabill-billing`                    |
| `CACHE_CLIENT`                     | Client library for all Valkey connections (BullMQ queues, caches, update state): `glide` (Valkey GLIDE) or `ioredis` | `glide`                               |
| `QUEUE_ROLE`                       | `api`, `scheduler`, `worker`, or `all`                                                                               | `api` in API container                |
| `QUEUE_WORKER_CONCURRENCY`         | Parallel jobs of a queue without a value of its own                                                                  | `5`                                   |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>` | Parallel jobs of one queue, see [Queues](#queues)                                                                    | see the table of queues               |
| `QUEUE_WORKER_QUEUES`              | Queues this worker serves, separated by commas                                                                       | empty (all)                           |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`   | How often finished jobs past their time are deleted                                                                  | `1h`                                  |
| `DB_POOL_SIZE`                     | Database connections per process                                                                                     | `20`                                  |
| `QUEUE_BULL_BOARD_ENABLED`         | Mount Bull Board UI on API / `all` only                                                                              | `false`                               |
| `QUEUE_BULL_BOARD_PATH`            | Bull Board route                                                                                                     | `/admin/queues`                       |
| `QUEUE_BULL_BOARD_USERNAME`        | HTTP Basic username                                                                                                  | `admin`                               |
| `QUEUE_BULL_BOARD_PASSWORD`        | HTTP Basic password (required)                                                                                       | empty; required when Bull Board is on |

Scheduler interval variables (`BILLING_SCHEDULER_INTERVAL`, `EXPIRATION_SCHEDULER_INTERVAL`, `CONFIG_CHANGE_SCHEDULER_INTERVAL`, etc.) control **coordinator repeat** intervals in BullMQ. Config-change reclaim uses `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS` (not an interval), see [Subscription Config Change](../features/subscription-config-change.md#operations).

## Docker Compose

`apps/decabill/backend-billing-manager/docker-compose.yaml` defines:

- `valkey` (host port **6380** by default)
- `backend-billing-manager` (API, `QUEUE_ROLE=api`, port **3200**)
- `backend-billing-manager-scheduler` (`QUEUE_ROLE=scheduler`)
- `backend-billing-manager-worker` (`QUEUE_ROLE=worker`)

Billing Valkey is published on host port **6380** so it can run alongside other Valkey instances on **6379**.

## Bull Board

Administrators find the state of queues, schedules and services on the [Queues](../features/queues.md) page of the console. Bull Board is the additional technical view.

Off by default. When you enable it on the API container (`QUEUE_BULL_BOARD_ENABLED=true`, together with a password):

- URL: **`http://localhost:3200/admin/queues`** (billing API port **3200**)
- Path is **not** under the Nest global `/api` prefix
- HTTP Basic authentication: `QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`

Startup fails in production if the board is enabled without a password.

Finished jobs stay visible for a while: completed jobs for **48 hours**, failed jobs for **14 days** (completed e-mails for 1 hour, failed ones for 1 day, because they contain personal data). The job `queue-history-cleanup` then deletes them, every hour by default (`QUEUE_HISTORY_CLEANUP_INTERVAL`). The **last three runs** of every schedule always stay.

Unit jobs use a **stable jobId** as an in-flight lock: enqueue is skipped while a job with that id is waiting or active. Before add, `enqueueUnitJob` removes a completed or failed record with the same id and enqueues the next run. BullMQ 5 treats a second add with that id as a successful no-op, so coordinators (for example `contributor-collect`) would otherwise stay stuck behind Bull Board retention.

Bull Board routes bypass the API origin allowlist and HybridAuthGuard so dashboard actions (retry, delete, clean) work with browser Basic auth.

Worker and scheduler containers never serve Bull Board, because they have no HTTP server.

## Tenant Context in Jobs

Unit jobs resolve `tenant_id` from job payload data so multi-tenant billing runs stay scoped.

## Related documentation

- **[Environment Configuration](./environment-configuration.md)** Valkey and scheduler variables
- **[Local Development](./local-development.md)** `QUEUE_ROLE=all` locally
- **[Docker Deployment](./docker-deployment.md)** Compose services
- **[Multi-tenancy](../features/multi-tenancy.md)** `X-Tenant` and `TENANTS`

---

_For production queue hardening, see [Production Checklist](./production-checklist.md)._
