<!-- nav: Queues -->

# Queues (Agenstra)

Shows administrators what the background jobs, the schedules and the services of the installation are doing. You see whether something waits too long, which jobs have failed and why, and whether a worker or the scheduler is missing.

## Access

| Surface       | Path / rule                                                                              |
| ------------- | ---------------------------------------------------------------------------------------- |
| Console       | `/queues`, in the area System. Only administrators see it                                |
| REST          | `/admin/queues`                                                                          |
| Access tokens | `queues:read` to look, `queues:admin` to run or retry. Both only work for administrators |
| AI tools      | Not available through the MCP server                                                     |

## What you see

- **Queues:** jobs per state, how long the oldest one waits, and the number of running workers. Open a queue to see its jobs, filter them by state or name and open one.
- **Schedules:** the interval or pattern, the last run with its result and duration, and the next run.
- **Services:** state, role, version and when each one was last seen. The agent controller with its roles (API, worker, scheduler) and the agent manager of each workspace. Managers that sign in through OIDC are asked as well.

An agent manager has no queue of its own, but it works through chats and through changes to OpenCode one after another. If something waits there, the line of the manager shows how many wait and for how long.

Two warnings appear at the top of the page: no scheduler is running (then no schedule starts), and no running worker serves a queue (then its jobs wait).

The page follows changes by itself. You do not have to reload it.

## Run and retry

- **Retry** runs a failed job again, with the same data.
- **Run now** starts a schedule at once. It does not change when the next regular run starts. A schedule that is switched off cannot be started.

Who did this is noted in the job.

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

| Method | Path                                  | Purpose                                             |
| ------ | ------------------------------------- | --------------------------------------------------- |
| `GET`  | `/admin/queues`                       | Queues, services and whether a scheduler is running |
| `GET`  | `/admin/queues/schedules`             | Schedules with their last and next run              |
| `POST` | `/admin/queues/schedules/:name/run`   | Start a schedule now                                |
| `GET`  | `/admin/queues/:queue/jobs`           | Jobs of a queue, by state and name                  |
| `GET`  | `/admin/queues/:queue/jobs/:id`       | One job with its error and notes                    |
| `POST` | `/admin/queues/:queue/jobs/:id/retry` | Run a failed job again                              |

## Related documentation

- [Background jobs](../deployment/background-jobs.md) Queues, jobs, settings and Bull Board
- [Application updates](./application-updates.md) Versions of the running services
