# @agenstra/github

Deployments with GitHub Actions.

## Terms

| Term               | Meaning                                                                     |
| ------------------ | --------------------------------------------------------------------------- |
| Repository         | `owner/name`                                                                |
| Workflow           | File name or id of a workflow in the repository                             |
| Dispatch           | Starts a workflow. Older servers do not answer with the run that it creates |
| Installation token | Access of a GitHub App for one hour, created with its private key           |

## Special rules

- New connections use a GitHub App. An access token works, too.
- A deployment always needs a workflow.
- When a dispatch does not name its run, `resolveDispatchedRun` looks for the newest one that fits.
- Installation tokens are only kept in memory.
