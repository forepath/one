# Agent tools

Several agents, each in its own worktree, share one computer. They cannot see each other's tests and builds, so everything that loads the computer goes through one queue:

```bash
node tools/agent/run-job.mjs small -- npx nx run <project>:test --maxWorkers=1 --output-style=static
node tools/agent/run-job.mjs heavy -- npx nx affected --target=build --base=<commit> --parallel=1
node tools/agent/run-job.mjs status
```

- **Small:** the tests of one file or one small library with one worker, or lint for one library.
- **Heavy:** everything affected, a large test suite, builds, images, containers, browser tests and commits, because the hook tests and builds. Only one runs at a time.

A job waits for a free place and for memory, and says what it is waiting for. How many small jobs run beside each other depends on the free memory and the cores:

| Memory      | Cores      | Small jobs                      |
| ----------- | ---------- | ------------------------------- |
| under 8 GB  | under 4    | 1, and none next to a heavy one |
| 8 to 16 GB  | 4 to 7     | 1                               |
| 16 to 32 GB | 8 to 15    | 2                               |
| over 32 GB  | 16 or more | 3                               |

If memory gets dangerously low, the job is stopped with exit code **75** and the line `STOPPED`. That is not a failed test: run it again later. The place of a job that ended or crashed is free again. The list of jobs is in the folder `agent-jobs` inside `.git`.

The rules are in `lib/rules.mjs`. Tests: `npx nx test agent-tools`.
