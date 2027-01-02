# @forepath/queues

Shows administrators what the queues, the schedules and the services of the application are doing

## Terms

| Term         | Meaning                                                               |
| ------------ | --------------------------------------------------------------------- |
| Queue        | Waiting line for the jobs of one topic                                |
| Job          | One piece of work in a queue                                          |
| Schedule     | Starts a job at fixed times                                           |
| Service      | A running process of the product, such as a worker                    |
| Group        | Many services of the same kind in one line, such as node agents       |
| Waiting line | Work that a service does one after another without a queue of its own |

## Special rules

- The product decides who may come in (`QueuesAccess`), and where the routes are.
- A job only shows the fields that it names in `visible`.
- No queue may be called `schedules`, because that is a route.
