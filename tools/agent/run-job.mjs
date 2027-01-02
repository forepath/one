#!/usr/bin/env node
// One queue for everything that loads the computer, shared by all worktrees of this repository. See README.md.
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { availableMemoryMb } from './lib/memory.mjs';
import { JobRegistry } from './lib/registry.mjs';
import { KINDS } from './lib/rules.mjs';
import { runJob } from './lib/runner.mjs';

const USAGE = `Usage: node tools/agent/run-job.mjs small|heavy -- <command> [arguments]
       node tools/agent/run-job.mjs status`;
const here = dirname(fileURLToPath(import.meta.url));
// The folder of the main repository, which is the same for all worktrees.
const shared = resolve(
  here,
  execFileSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: here,
    encoding: 'utf8',
  }).trim(),
);
const registry = new JobRegistry(
  process.env.AGENT_JOBS_FOLDER ?? join(shared, 'agent-jobs'),
);
const [kind, separator, ...command] = process.argv.slice(2);

if (kind === 'status') {
  const jobs = await registry.exclusive(() => registry.list());

  console.log(
    `${availableMemoryMb()} MB of memory free, ${jobs.length} job(s)`,
  );

  for (const job of jobs) {
    console.log(
      `${job.state} ${Math.round((Date.now() - job.created) / 1000)} s ${job.kind}: ${job.command.join(' ')}`,
    );
  }
} else if (
  !Object.hasOwn(KINDS, kind ?? '') ||
  separator !== '--' ||
  command.length === 0
) {
  console.error(USAGE);
  process.exitCode = 64;
} else {
  process.exitCode = await runJob({
    registry,
    kind,
    command,
    log: (line) => console.error(`[run-job] ${line}`),
  });
}
