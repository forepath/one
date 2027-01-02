# @agenstra/gitlab

Deployments with GitLab CI.

## Terms

| Term       | Meaning                                                           |
| ---------- | ----------------------------------------------------------------- |
| Repository | Path of a project with its groups, for example `group/app`        |
| Pipeline   | A run                                                             |
| Job log    | Output of one job. The log of a run is put together from its jobs |

## Special rules

- Only access tokens are supported.
- There is no separate workflow: the `.gitlab-ci.yml` of the project decides what runs.
