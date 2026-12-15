import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ActionRunner } from './action-runner';
import { resolveInterpreter, runScript } from './script-exec';

const ID = '11111111-2222-4333-8444-555555555555';

describe('runScript', () => {
  let runtimeDir: string;

  beforeEach(async () => {
    runtimeDir = await mkdtemp(join(tmpdir(), 'agent-exec-'));
  });

  it('runs commands through bash and reports stdout, stderr and the exit code', async () => {
    const result = await runScript(
      ID,
      { mode: 'command', script: 'echo out; echo err >&2; exit 3' },
      { runtimeDir, timeoutMs: 10_000 },
    );

    expect(result).toMatchObject({ exitCode: 3, stdout: 'out\n', stderr: 'err\n', truncated: false });
  });

  it('does not leak the agent environment into scripts', async () => {
    process.env['DECABILL_TEST_SECRET'] = 'leak';
    const result = await runScript(
      ID,
      { mode: 'command', script: 'echo "[${DECABILL_TEST_SECRET:-}]"' },
      { runtimeDir, timeoutMs: 10_000 },
    );

    delete process.env['DECABILL_TEST_SECRET'];
    expect(result.stdout).toBe('[]\n');
  });

  it('kills the process group on timeout', async () => {
    const result = await runScript(
      ID,
      { mode: 'command', script: 'sleep 30 & sleep 30' },
      { runtimeDir, timeoutMs: 300 },
    );

    expect(result.exitCode).toBeNull();
    expect(result.error).toMatch(/Timed out/);
    expect(result.durationMs).toBeLessThan(5_000);
  });

  it('caps output per stream', async () => {
    const result = await runScript(
      ID,
      { mode: 'command', script: 'head -c 5000 /dev/zero | tr "\\0" a', maxOutputBytes: 1024 },
      { runtimeDir, timeoutMs: 10_000 },
    );

    expect(result.stdout.length).toBe(1024);
    expect(result.truncated).toBe(true);
  });

  it('runs file scripts through their shebang interpreter and removes the file', async () => {
    const result = await runScript(
      ID,
      { mode: 'file', script: '#!/bin/sh\necho "file $0"' },
      { runtimeDir, timeoutMs: 10_000 },
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(`file ${join(runtimeDir, `action-${ID}`)}`);
    expect(await readdir(runtimeDir)).toEqual([]);
  });

  it('resolves interpreters from shebangs', () => {
    expect(resolveInterpreter('#!/usr/bin/env python3 -u\nprint(1)')).toEqual(['/usr/bin/env', 'python3', '-u']);
    expect(resolveInterpreter('echo 1')).toEqual(['/bin/bash']);
    expect(resolveInterpreter('#!\n')).toEqual(['/bin/bash']);
  });
});

describe('ActionRunner', () => {
  const action = (id: string) =>
    ({ t: 'action', id, kind: 'exec', timeoutMs: 1000, payload: { mode: 'command', script: 'x' } }) as const;

  it('runs an action id once (redelivery joins or replays the result)', async () => {
    let release: () => void = () => undefined;
    const executor = jest.fn(
      () =>
        new Promise<{ exitCode: number; stdout: string; stderr: string; truncated: boolean; durationMs: number }>(
          (resolve) => {
            release = () => resolve({ exitCode: 0, stdout: 'ok', stderr: '', truncated: false, durationMs: 1 });
          },
        ),
    );
    const runner = new ActionRunner('/tmp', executor);
    const first = runner.run(action(ID));
    const second = runner.run(action(ID));

    expect(runner.isKnown(ID)).toBe(true);
    release();
    await expect(first).resolves.toMatchObject({ stdout: 'ok' });
    await expect(second).resolves.toMatchObject({ stdout: 'ok' });
    await expect(runner.run(action(ID))).resolves.toMatchObject({ stdout: 'ok' });
    expect(executor).toHaveBeenCalledTimes(1);
  });

  it('limits parallel executions and turns executor errors into results', async () => {
    const releases: Array<() => void> = [];
    const executor = jest.fn(
      (id: string) =>
        new Promise<never>((_, reject) => {
          releases.push(() => reject(new Error(`boom ${id}`)));
        }),
    );
    const runner = new ActionRunner('/tmp', executor);
    const ids = Array.from({ length: 6 }, (_, i) => `11111111-2222-4333-8444-55555555555${i}`);
    const runs = ids.map((id) => runner.run(action(id)));

    await new Promise((r) => setImmediate(r));
    expect(executor).toHaveBeenCalledTimes(4);
    releases.splice(0).forEach((release) => release());
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    expect(executor).toHaveBeenCalledTimes(6);
    releases.splice(0).forEach((release) => release());
    const results = await Promise.all(runs);

    expect(results[0]).toMatchObject({ exitCode: null, error: `boom ${ids[0]}` });
  });
});

describe('runScript with background processes', () => {
  it('finishes shortly after the script exits even if a daemon keeps the output open', async () => {
    const runtimeDir = await mkdtemp(join(tmpdir(), 'agent-exec-'));
    const started = Date.now();
    const result = await runScript(
      '11111111-2222-4333-8444-555555555556',
      { mode: 'command', script: '(sleep 20 &) ; echo started' },
      { runtimeDir, timeoutMs: 15_000 },
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('started');
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

describe('ActionJournal (at most once across restarts)', () => {
  const action = (id: string) =>
    ({ t: 'action', id, kind: 'exec', timeoutMs: 1000, payload: { mode: 'command', script: 'x' } }) as const;
  const ok = { exitCode: 0, stdout: 'ok', stderr: '', truncated: false, durationMs: 1 };

  it('re-sends a stored result and reports an interrupted action instead of running it again', async () => {
    const { ActionJournal, INTERRUPTED_ERROR } = await import('./action-journal');
    const dir = await mkdtemp(join(tmpdir(), 'agent-journal-'));
    const executor = jest.fn(async () => ok);
    const id = '22222222-2222-4333-8444-555555555555';

    // First process: runs the action once.
    await new ActionRunner('/tmp', executor, new ActionJournal(dir)).run(action(id));
    expect(executor).toHaveBeenCalledTimes(1);

    // Restarted process (empty memory): the result comes from the journal.
    await expect(new ActionRunner('/tmp', executor, new ActionJournal(dir)).run(action(id))).resolves.toEqual(ok);
    expect(executor).toHaveBeenCalledTimes(1);

    // An action that was running when the process died (e.g. the script rebooted the host) is not run again.
    const interruptedId = '33333333-2222-4333-8444-555555555555';

    await new ActionJournal(dir).markStarted(interruptedId);
    await expect(
      new ActionRunner('/tmp', executor, new ActionJournal(dir)).run(action(interruptedId)),
    ).resolves.toMatchObject({
      exitCode: null,
      error: INTERRUPTED_ERROR,
    });
    expect(executor).toHaveBeenCalledTimes(1);
  });

  it('refuses ids that are not UUIDs as file names', async () => {
    const { ActionJournal } = await import('./action-journal');
    const journal = new ActionJournal(await mkdtemp(join(tmpdir(), 'agent-journal-')));

    await expect(journal.markStarted('../../etc/passwd')).rejects.toThrow('Invalid action id');
    await expect(journal.lookup('../x')).resolves.toBeNull();
  });
});
