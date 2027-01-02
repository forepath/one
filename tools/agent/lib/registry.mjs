import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const LOCK_IS_OLD_MS = 10_000;
/** Longer than any pause between two signs of life, even after the computer slept. */
const JOB_IS_OLD_MS = 10 * 60_000;

function isAlive(pid) {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The jobs of all worktrees, one file per job in a folder they share. */
export class JobRegistry {
  constructor(folder, { alive = isAlive } = {}) {
    this.folder = folder;
    this.alive = alive;
    this.lock = join(folder, 'lock');
    mkdirSync(folder, { recursive: true });
  }

  /** Runs `work` while no other process reads or changes the list. */
  async exclusive(work) {
    for (;;) {
      try {
        mkdirSync(this.lock);
        break;
      } catch (error) {
        if (error.code !== 'EEXIST' && error.code !== 'EPERM') throw error;
      }

      this.removeAbandonedLock();
      await pause(20 + Math.random() * 80);
    }

    try {
      return work();
    } finally {
      rmSync(this.lock, { recursive: true, force: true });
    }
  }

  removeAbandonedLock() {
    try {
      if (Date.now() - statSync(this.lock).mtimeMs > LOCK_IS_OLD_MS) {
        rmSync(this.lock, { recursive: true, force: true });
      }
    } catch {
      // Given back in the meantime.
    }
  }

  /** All jobs whose process still runs. The places of the others are free again. */
  list() {
    const jobs = [];

    for (const name of readdirSync(this.folder).filter((file) =>
      file.endsWith('.json'),
    )) {
      const file = join(this.folder, name);

      try {
        const job = JSON.parse(readFileSync(file, 'utf8'));

        if (
          this.alive(job.pid) &&
          Date.now() - statSync(file).mtimeMs < JOB_IS_OLD_MS
        )
          jobs.push(job);
        else rmSync(file, { force: true });
      } catch {
        // Ended while the list was read.
      }
    }

    return jobs;
  }

  save(job) {
    const file = this.fileOf(job);

    writeFileSync(`${file}.new`, JSON.stringify(job));
    renameSync(`${file}.new`, file);
  }

  /** Sign of life. */
  touch(job) {
    const now = new Date();

    try {
      utimesSync(this.fileOf(job), now, now);
    } catch {
      this.save(job);
    }
  }

  remove(job) {
    rmSync(this.fileOf(job), { force: true });
  }

  fileOf({ id }) {
    return join(this.folder, `${id}.json`);
  }
}
