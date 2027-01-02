import { execFileSync, spawn } from 'node:child_process';
import os from 'node:os';

import { availableMemoryMb } from './memory.mjs';
import { DANGER_MB, reasonToWait } from './rules.mjs';

/** Exit code of a job that was stopped for lack of memory. It says nothing about the tests. */
export const STOPPED_EXIT_CODE = 75;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ends a program together with everything it started. */
export function stopTree(pid, signal) {
  try {
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    else process.kill(-pid, signal);
  } catch {
    // Already ended.
  }
}

/** Waits for a place, runs the command and returns its exit code. */
export async function runJob({
  registry,
  kind,
  command,
  log,
  memory = availableMemoryMb,
  cores = os.cpus().length,
  checkMs = 2000,
  graceMs = 10_000,
}) {
  const created = Date.now();
  const job = {
    id: `${created}-${process.pid}`,
    pid: process.pid,
    kind,
    command,
    created,
    state: 'waiting',
  };
  let lastReason;

  await registry.exclusive(() => registry.save(job));

  try {
    while (job.state === 'waiting') {
      const reason = await registry.exclusive(() => {
        const wait = reasonToWait(job, registry.list(), {
          availableMb: memory(),
          cores,
        });

        if (!wait) {
          job.state = 'running';
          registry.save(job);
        }

        return wait;
      });

      if (!reason) break;

      if (reason.replace(/\d+/g, '') !== lastReason?.replace(/\d+/g, ''))
        log(`waiting: ${reason}`);

      lastReason = reason;
      registry.touch(job);
      await pause(checkMs);
    }

    log(
      `started after ${Math.round((Date.now() - created) / 1000)} s (${kind})`,
    );

    return await runCommand({ registry, job, log, memory, checkMs, graceMs });
  } finally {
    registry.remove(job);
  }
}

function runCommand({ registry, job, log, memory, checkMs, graceMs }) {
  const windows = process.platform === 'win32';
  const [program, ...args] = job.command;
  // npm and npx are scripts on Windows, which need a shell.
  const child = spawn(program, args, {
    stdio: 'inherit',
    detached: !windows,
    shell: windows,
  });
  let stopped = false;
  let force;

  const stop = () => {
    stopTree(child.pid, 'SIGTERM');
    force ??= setTimeout(() => stopTree(child.pid, 'SIGKILL'), graceMs);
  };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];

  for (const signal of signals) process.on(signal, stop);

  const watch = setInterval(() => {
    registry.touch(job);

    const free = memory();

    if (!stopped && free < DANGER_MB) {
      stopped = true;
      log(
        `STOPPED: only ${free} MB of memory were left. This is no failed test, run the job again later.`,
      );
      stop();
    }
  }, checkMs);

  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code, signal) =>
      resolve(
        stopped
          ? STOPPED_EXIT_CODE
          : (code ?? 128 + os.constants.signals[signal]),
      ),
    );
  }).finally(() => {
    clearInterval(watch);
    clearTimeout(force);

    for (const signal of signals) process.off(signal, stop);
  });
}
