<!-- nav: Background Jobs -->

# Background jobs (BullMQ)

Background work for **backend agent controller** runs through **Valkey + BullMQ** instead of in-process `setInterval` loops in the API container.

## Architecture

| Role                                 | `QUEUE_ROLE` | HTTP API | Registers repeatable coordinators | Processes unit jobs |
| ------------------------------------ | ------------ | -------- | --------------------------------- | ------------------- |
| API (default in compose API service) | `api`        | Yes      | No                                | No                  |
| Scheduler                            | `scheduler`  | No       | Yes                               | No                  |
| Worker                               | `worker`     | No       | No                                | Yes                 |
| Local all-in-one                     | `all`        | Yes      | Yes                               | Yes                 |

Each backend stack has its own **Valkey** service in Docker Compose. Workers and schedulers use the **same environment variables** as the API (database, tokens, scheduler intervals, etc.). **Database migrations** run only on containers with `QUEUE_ROLE=api` or `QUEUE_ROLE=all` (faster worker/scheduler startup, no concurrent migration runners).

### Startup order

1. Start **Valkey** and **Postgres** (and other dependencies).
2. Start the **API** container (`QUEUE_ROLE=api`) and wait until it is healthy so migrations have run.
3. Start **scheduler** and **worker** containers (Docker Compose `depends_on` with `service_healthy` on the API service enforces this when using the provided compose files).

Workers and schedulers assume the API has already applied schema migrations. Running workers before the API in a fresh environment can cause query errors until migrations complete.

## Jobs

Every job has a file of its own that names its queue, schedule, time limit and attempts:

- Jobs: `libs/domains/agenstra/backend/feature-agent-controller/src/lib/jobs/*.job.ts`, listed in `controller-jobs.ts`
- Jobs of areas: `src/jobs/*.job.ts` in the library of the area, listed in its `*.area.ts`. The check of the isolation levels lies in `libs/domains/agenstra/areas/workspaces/controller`
- Queues: `libs/domains/agenstra/backend/feature-agent-controller/src/lib/queue/controller-queues.ts`

### Queues

Kinds of work that must not hold up each other have their own queue. Every worker serves all of them, each with its own number of parallel jobs:

| Queue            | Jobs at the same time per worker | Work                                                                                              |
| ---------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `schedule`       | 3                                | All coordinators, so that no slow job delays a schedule                                           |
| `emails`         | 5                                | E-mails                                                                                           |
| `webhooks`       | 10                               | Webhook deliveries                                                                                |
| `agent-runs`     | 10                               | Agent tasks and autonomous tickets                                                                |
| `agent-handoffs` | 5                                | Handoffs between agents. Separate, because a run waits for the answer to its handoff              |
| `workspaces`     | 10                               | Everything that talks to the agent managers: configuration, layer files, egress events, isolation |
| `deployments`    | 3                                | Deployment runs of CI/CD providers                                                                |
| `knowledge`      | 3                                | Context imports, embeddings, workspace graph                                                      |
| `maintenance`    | 2                                | Cleanup, search indexes, provider and MCP server lists, update check                              |
| `contributors`   | 5                                | Jobs of add-ons                                                                                   |

- **More or fewer parallel jobs:** `QUEUE_WORKER_CONCURRENCY_<QUEUE>`, with upper-case letters and `_` instead of `-`, for example `QUEUE_WORKER_CONCURRENCY_AGENT_RUNS=20`. Without it, the value in the table applies.
- **A worker for certain queues only:** `QUEUE_WORKER_QUEUES=agent-runs,agent-handoffs`. Together, your workers must cover all queues. An unknown name stops the start.
- **Database connections:** all jobs of a process share `DB_POOL_SIZE` connections (default 20). Raise it with the number of parallel jobs, and keep the sum of all processes below `max_connections` of PostgreSQL.
- **Time limit:** every job has one. A job that exceeds it is cancelled and counts as a failed attempt.
- **Stopped worker:** a job that was running continues on another worker as soon as its lock has expired.

### Update from an older version

Older versions used the single queue `agent-controller`. Jobs that still wait there after the update are processed, including delayed jobs and retries. Their schedules are moved to the new queues at the first start of the scheduler. Stop all workers and schedulers of the old version before you start the new one.

### Job list

Coordinators fan out **unit jobs** (one ticket, one import config, etc.). BullMQ `jobId` values prevent duplicate active work for the same entity. Custom job IDs use `.` separators and only allowed characters (alphanumeric, `.`, `-`, `_`, `~`), for example `coordinator.egress-events-ingest`. Colons and slashes are not valid.

Notification delivery jobs:

- `webhook-deliver`: outbound webhook HTTPS delivery
- `email-deliver`: transactional identity email (Handlebars + nodemailer)

See [Email notifications](../features/email-notifications.md).

Further jobs:

- `update-check`: daily GitHub Releases fetch + Valkey state refresh (`UPDATE_CHECK_CRON`, timezone `UPDATE_CHECK_TIMEZONE`)
- `search-reindex.coordinator` / `search-reindex.unit` / `search-index-sync.unit`: OpenSearch index backfill and live sync retries (`SEARCH_REINDEX_INTERVAL`, default 15m). See [Search indexes](../features/search-indexes.md).
- `opencode-providers.refresh`: fetch [models.dev](https://models.dev/) `api.json` (providers + models) and upsert into `opencode_providers` (`OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS`, default 24h). On first startup with an empty table, or when all rows have empty `models`, a one-shot bootstrap job is enqueued. See [Agent configuration](../features/agent-configuration.md).
- `opencode-mcp-servers.refresh`: walk all cursor pages of the [official MCP Registry](https://registry.modelcontextprotocol.io/docs) `GET /v0.1/servers?version=latest` and upsert into `opencode_mcp_servers` (`OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS`, default 24h). On first startup with an empty table, a one-shot bootstrap job is enqueued. See [Agent configuration](../features/agent-configuration.md).
- `opencode-config-sync.coordinator` / `.unit`: retry durable per-agent OpenCode effective-config sync targets (`pending`/`failed`). Interval `OPENCODE_CONFIG_SYNC_INTERVAL_MS` (default 30s), batch `OPENCODE_CONFIG_SYNC_BATCH_SIZE`.
- `opencode-layer-files-sync.coordinator` / `.unit`: retry layer-file emit targets (`pending`/`failed`). Interval `OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS` (default 30s), batch `OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE`.
- `egress-events-ingest.coordinator` / `.unit`: pull aggregated egress guard decisions from each workspace's agent manager (`GET /api/egress/events`) into `statistics_egress_events` and publish `egress.*` notifications. Interval `EGRESS_EVENTS_INGEST_INTERVAL_MS` (default 30s; `0` disables), batch `EGRESS_EVENTS_INGEST_BATCH_SIZE` (default 10). See [Egress Filtering](../features/egress-filtering.md).
- `isolation-capabilities.coordinator` / `.unit`: refresh the container isolation capabilities of each workspace's agent manager (`GET /api/isolation`), update `client_isolation_snapshots` and publish `isolation.*` transition notifications. Workspaces with the oldest snapshot go first. Interval `ISOLATION_CAPABILITIES_INTERVAL_MS` (default 15m; `0` disables), batch `ISOLATION_CAPABILITIES_BATCH_SIZE` (default 25). See [Container Isolation Levels](../features/container-isolation.md).
- `deployment-run-poll.coordinator`: refresh active workspace deployment runs from their CI/CD provider (least recently refreshed first), resolve dispatched GitHub runs and Jenkins queue items to provider run ids, emit `deploymentRunUpsert` / `deploymentWorkflowUpsert` and publish `deployment_run.completed`. Interval `DEPLOYMENT_RUN_POLL_INTERVAL_MS` (default 30s; `0` disables), batch `DEPLOYMENT_RUN_POLL_BATCH` (default 50).
- `deployment-history-sync.coordinator`: import recent runs started on the provider as `external` runs of enabled deployment workflows (round robin, `DEPLOYMENT_RUN_POLL_BATCH` workflows per tick). Interval `DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS` (default 5m; `0` disables).

See [Application updates](../features/application-updates.md).

## Valkey (or Redis) and queue environment variables

The bundled Compose stacks run **[Valkey](https://valkey.io)**, the open-source, Redis-compatible in-memory store. Valkey and Redis (7.2+) are interchangeable here. Configure the connection with the `VALKEY_*` variables or the legacy `REDIS_*` names. When both are set, the family matching `CACHE_CLIENT` wins (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`) and the other one is the fallback.

| Variable                           | Purpose                                                                                                              | Default (local)                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `VALKEY_HOST`                      | Valkey hostname                                                                                                      | `localhost` / compose service `valkey` |
| `VALKEY_PORT`                      | Valkey port                                                                                                          | `6379`                                 |
| `VALKEY_PASSWORD`                  | Optional password                                                                                                    | empty                                  |
| `VALKEY_DB`                        | Valkey database index                                                                                                | `0`                                    |
| `VALKEY_KEY_PREFIX`                | Key namespace                                                                                                        | `agenstra-controller`                  |
| `CACHE_CLIENT`                     | Client library for all Valkey connections (BullMQ queues, caches, update state): `glide` (Valkey GLIDE) or `ioredis` | `glide`                                |
| `QUEUE_ROLE`                       | `api`, `scheduler`, `worker`, or `all`                                                                               | `all` (local), `api` in API container  |
| `QUEUE_WORKER_CONCURRENCY`         | Parallel jobs of a queue without a value of its own                                                                  | `5`                                    |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>` | Parallel jobs of one queue, see [Queues](#queues)                                                                    | see the table of queues                |
| `QUEUE_WORKER_QUEUES`              | Queues this worker serves, separated by commas                                                                       | empty (all)                            |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`   | How often finished jobs past their time are deleted                                                                  | `1h`                                   |
| `DB_POOL_SIZE`                     | Database connections per process                                                                                     | `20`                                   |
| `QUEUE_BULL_BOARD_ENABLED`         | Mount Bull Board UI on API / `all` only                                                                              | `false`                                |
| `QUEUE_BULL_BOARD_PATH`            | Bull Board route                                                                                                     | `/admin/queues`                        |
| `QUEUE_BULL_BOARD_USERNAME`        | HTTP Basic username                                                                                                  | `admin`                                |
| `QUEUE_BULL_BOARD_PASSWORD`        | HTTP Basic password (required)                                                                                       | empty; required when Bull Board is on  |

Existing `*_SCHEDULER_INTERVAL*` variables now control **coordinator repeat** intervals (milliseconds).

## Docker Compose

Each backend `docker-compose.yaml` defines:

- `valkey`
- `backend-agent-controller` (API, `QUEUE_ROLE=api`)
- `backend-agent-controller-scheduler` (`QUEUE_ROLE=scheduler`)
- `backend-agent-controller-worker` (`QUEUE_ROLE=worker`)

## Bull Board

Administrators find the state of queues, schedules and services on the [Queues](../features/queues.md) page of the console. Bull Board is the additional technical view.

Bull Board is off by default. When you enable it on the API container (`QUEUE_BULL_BOARD_ENABLED=true`, together with a password), it is served at **`QUEUE_BULL_BOARD_PATH`** (default **`/admin/queues`**) on the API port (controller **3100**). That path is excluded from the Nest global `/api` prefix, so use `http://localhost:3100/admin/queues`, not `/api/admin/queues`.

Bull Board uses **HTTP Basic authentication** (`QUEUE_BULL_BOARD_USERNAME` / `QUEUE_BULL_BOARD_PASSWORD`). Startup fails in production if the board is enabled without a password.

Finished jobs stay visible for a while: completed jobs for **48 hours**, failed jobs for **14 days** (completed e-mails for 1 hour, failed ones for 1 day, because they contain personal data). The job `queue-history-cleanup` then deletes them, every hour by default (`QUEUE_HISTORY_CLEANUP_INTERVAL`). The **last three runs** of every schedule always stay.

Unit jobs use a **stable jobId** as an in-flight lock: enqueue is skipped while a job with that id is waiting or active. Before add, `enqueueUnitJob` removes a completed or failed record with the same id and enqueues the next run. BullMQ 5 treats a second add with that id as a successful no-op, so coordinators would otherwise stay stuck behind Bull Board retention.

Bull Board routes bypass the API **origin allowlist**, **HybridAuthGuard**, and **OIDC guards** (when `AUTHENTICATION_METHOD=oidc`) so dashboard actions (retry, delete, clean) are not blocked with `403 Forbidden` when the UI sends browser `Origin` headers or `Authorization: Basic` instead of the API key or OIDC token.

Worker and scheduler containers never serve Bull Board, because they have no HTTP server.

## Related documentation

- [Environment configuration](./environment-configuration.md) Queue and Valkey variables
- [Local development](./local-development.md) Local API, worker, and scheduler setup
- [Docker deployment](./docker-deployment.md) Compose services for queue roles
