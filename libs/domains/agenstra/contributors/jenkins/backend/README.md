# @agenstra/jenkins

Deployments with Jenkins.

## Terms

| Term       | Meaning                                                                      |
| ---------- | ---------------------------------------------------------------------------- |
| Repository | Full name of a job with its folders, for example `team/app`                  |
| Branch     | Job below a multibranch pipeline                                             |
| Queue item | A build that has not started yet. Its run id starts with `queue:`            |
| Crumb      | Protection of Jenkins against foreign requests; not needed with an API token |

## Special rules

- There is no public instance, so every connection needs a base address, and a user name for its API token.
- A build has one log for everything, which is shown as the job `console`.
