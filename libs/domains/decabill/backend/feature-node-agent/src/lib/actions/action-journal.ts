import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ScriptExecResult } from './script-exec';

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEPT_RESULTS = 200;

export type JournalEntry = { state: 'interrupted' } | { state: 'finished'; result: ScriptExecResult };

/** Error reported for an action that was running when the agent stopped (restart, crash, reboot). */
export const INTERRUPTED_ERROR = 'Interrupted by an agent restart or reboot; not run again';

/**
 * Persistent record of executed actions (state dir, 0700): an action id is marked before its script starts and its
 * result is kept afterwards. After a restart the agent therefore never runs a redelivered action a second time: it
 * re-sends the stored result, or reports an action that was interrupted mid-run instead of starting it again (a
 * script that rebooted the host would otherwise loop).
 */
export class ActionJournal {
  constructor(private readonly dir: string) {}

  async lookup(id: string): Promise<JournalEntry | null> {
    if (!ID_PATTERN.test(id)) return null;

    try {
      const raw = await readFile(this.file(id, 'result'), 'utf8');

      return { state: 'finished', result: JSON.parse(raw) as ScriptExecResult };
    } catch {
      // no stored result
    }

    try {
      await stat(this.file(id, 'started'));

      return { state: 'interrupted' };
    } catch {
      return null;
    }
  }

  async markStarted(id: string): Promise<void> {
    if (!ID_PATTERN.test(id)) throw new Error('Invalid action id');

    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await writeFile(this.file(id, 'started'), String(Date.now()), { mode: 0o600 });
  }

  async saveResult(id: string, result: ScriptExecResult): Promise<void> {
    if (!ID_PATTERN.test(id)) return;

    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await writeFile(this.file(id, 'result'), JSON.stringify(result), { mode: 0o600 });
    await rm(this.file(id, 'started'), { force: true });
    await this.prune();
  }

  private async prune(): Promise<void> {
    const results = (await readdir(this.dir)).filter((name) => name.endsWith('.result.json'));

    if (results.length <= KEPT_RESULTS) return;

    const withTimes = await Promise.all(
      results.map(async (name) => ({ name, mtime: (await stat(join(this.dir, name))).mtimeMs })),
    );

    withTimes.sort((a, b) => a.mtime - b.mtime);

    for (const entry of withTimes.slice(0, withTimes.length - KEPT_RESULTS)) {
      await rm(join(this.dir, entry.name), { force: true });
    }
  }

  private file(id: string, kind: 'started' | 'result'): string {
    return join(this.dir, kind === 'started' ? `${id}.started` : `${id}.result.json`);
  }
}
