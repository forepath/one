import { spawnSync } from 'child_process';

import { DETACHED_RUN_STARTED_MARKER } from './constants/host-detached-run.constants';
import {
  buildDetachedRunCleanupScript,
  buildDetachedRunStartScript,
  buildDetachedRunStatusScript,
  buildDetachedRunStopScript,
  detachedRunUnitName,
  isDetachedRunStarted,
  parseDetachedRunStatus,
} from './host-detached-run.utils';

const RUN_A = '0b6f6c3e-8f3e-4a52-9f3a-0d6c1b2a3c4d';
const RUN_B = '1c7a7d4f-9a4f-4b63-8a4b-1e7d2c3b4d5e';

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

describe('host-detached-run.utils', () => {
  it('builds unit names from validated module and run ids', () => {
    expect(detachedRunUnitName('antivirus', RUN_A)).toBe(`decabill-antivirus-${RUN_A}`);
    expect(() => detachedRunUnitName('anti virus', RUN_A)).toThrow();
    expect(() => detachedRunUnitName('antivirus', 'x; rm -rf /')).toThrow();
    expect(() => detachedRunUnitName('../etc', RUN_A)).toThrow();
  });

  it('ships the script base64-encoded and starts a transient unit', () => {
    const script = buildDetachedRunStartScript({ module: 'update-manager', runId: RUN_A, script: "echo 'hi' $HOME" });

    expect(bashSyntaxError(script)).toBeNull();
    expect(script).toContain(`--unit=decabill-update-manager-${RUN_A}`);
    expect(script).toContain(DETACHED_RUN_STARTED_MARKER);
    expect(script).not.toContain("echo 'hi'");

    const payload = /printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d/.exec(script)?.[1] ?? '';

    expect(Buffer.from(payload, 'base64').toString('utf-8')).toContain("echo 'hi' $HOME");
  });

  it('builds syntactically valid status, stop and cleanup scripts', () => {
    expect(bashSyntaxError(buildDetachedRunStatusScript({ module: 'antivirus', runIds: [RUN_A, RUN_B] }))).toBeNull();
    expect(bashSyntaxError(buildDetachedRunStopScript({ module: 'antivirus', runId: RUN_A }))).toBeNull();
    expect(bashSyntaxError(buildDetachedRunCleanupScript({ module: 'antivirus', days: 30 }))).toBeNull();
    expect(buildDetachedRunCleanupScript({ module: 'antivirus', days: -5 })).toContain('-mtime +1 ');
  });

  it('reports runs through the status script (executed with stubbed systemctl)', () => {
    const dir = spawnSync('mktemp', ['-d'], { encoding: 'utf-8' }).stdout.trim();

    if (!dir) return;

    const status = buildDetachedRunStatusScript({ module: 'antivirus', runIds: [RUN_A, RUN_B] }).replaceAll(
      '/var/lib/decabill/antivirus/runs',
      dir,
    );
    const setup = [
      `printf 'line1\\nline2\\n' > ${dir}/${RUN_A}.log`,
      `echo 3 > ${dir}/${RUN_A}.exit`,
      `touch ${dir}/${RUN_B}.sh`,
      'systemctl() { return 1; }',
    ].join('\n');
    const result = spawnSync('bash', ['-c', `${setup}\n${status}`], { encoding: 'utf-8' });

    spawnSync('rm', ['-rf', dir]);

    if (result.error) return;

    expect(parseDetachedRunStatus(result.stdout)).toEqual([
      { runId: RUN_A, state: 'exited', exitCode: 3, logTail: 'line1\nline2\n' },
      { runId: RUN_B, state: 'lost', exitCode: null, logTail: '' },
    ]);
  });

  it('parses status output and ignores foreign lines', () => {
    const tail = Buffer.from('done\n').toString('base64');
    const stdout = [
      'noise',
      `@@run ${RUN_A} running -`,
      tail,
      `@@run ${RUN_B} exited 0`,
      '',
      '@@run bad exited 0',
    ].join('\n');

    expect(parseDetachedRunStatus(stdout)).toEqual([
      { runId: RUN_A, state: 'running', exitCode: null, logTail: 'done\n' },
      { runId: RUN_B, state: 'exited', exitCode: 0, logTail: '' },
    ]);
    expect(isDetachedRunStarted(`x\n${DETACHED_RUN_STARTED_MARKER}\n`)).toBe(true);
    expect(isDetachedRunStarted('')).toBe(false);
  });
});
