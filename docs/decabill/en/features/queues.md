<!-- nav: Queues -->

# Queues (Decabill)

Shows administrators what the background jobs, the schedules and the services of the installation are doing. You see whether something waits too long, which jobs have failed and why, and whether a worker or the scheduler is missing.

## Access

| Surface       | Path / rule                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Console       | `/queues`, in the area System. Only administrators see it, and only in tenants that may use global views |
| REST          | `/admin/billing/queues`                                                                                  |
| Access tokens | `queues:read` to look, `queues:admin` to run or retry. Both only work for administrators                 |
| AI tools      | Not available through the MCP server                                                                     |

A queue holds the jobs of all tenants. So the page and its routes are only open to administrators of tenants that are listed in `TENANTS_ALLOW_GLOBAL_VIEWS`.

## What you see

- **Queues:** jobs per state, how long the oldest one waits, and the number of running workers. Open a queue to see its jobs, filter them by state or name and open one.
- **Schedules:** the interval or pattern, the last run with its result and duration, and the next run.
- **Services:** state, role, version and when each one was last seen. The billing manager with its roles (API, worker, scheduler). Node agents are shown as one line with the number that is connected.

Two warnings appear at the top of the page: no scheduler is running (then no schedule starts), and no running worker serves a queue (then its jobs wait).

The page follows changes by itself. You do not have to reload it.

## Run and retry

- **Retry** runs a failed job again, with the same data.
- **Run now** starts a schedule at once. It does not change when the next regular run starts. A schedule that is switched off cannot be started.

Who did this is noted in the job. They are also written to the activity log of the tenant.

## What is not shown

A job can contain personal data. The page therefore only shows the few fields that each job releases for it, such as the id of an invoice, never the whole content.

Finished jobs are deleted after a while, see [Background jobs](../deployment/background-jobs.md).

## State of a service

| State         | Meaning                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------- |
| Online        | It answers, and everything it depends on works                                                |
| Limited       | It answers, but something it depends on does not work                                         |
| Not reachable | It has missed three checks in a row. The page shows since when, and the reason if it is known |

Services report every minute, so it takes about three minutes until one counts as not reachable. After 24 hours without an answer it disappears from the list. [Application updates](./application-updates.md) uses the same information.

## API

| Method | Path                                          | Purpose                                             |
| ------ | --------------------------------------------- | --------------------------------------------------- |
| `GET`  | `/admin/billing/queues`                       | Queues, services and whether a scheduler is running |
| `GET`  | `/admin/billing/queues/schedules`             | Schedules with their last and next run              |
| `POST` | `/admin/billing/queues/schedules/:name/run`   | Start a schedule now                                |
| `GET`  | `/admin/billing/queues/:queue/jobs`           | Jobs of a queue, by state and name                  |
| `GET`  | `/admin/billing/queues/:queue/jobs/:id`       | One job with its error and notes                    |
| `POST` | `/admin/billing/queues/:queue/jobs/:id/retry` | Run a failed job again                              |

## Related documentation

- [Background jobs](../deployment/background-jobs.md) Queues, jobs, settings and Bull Board
- [Application updates](./application-updates.md) Versions of the running services
