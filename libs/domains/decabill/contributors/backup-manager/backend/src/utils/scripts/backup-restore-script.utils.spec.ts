import { spawnSync } from 'node:child_process';

import { restoreInput } from '../../testing/backup-script-inputs.testing';

import { buildRestoreScript } from './backup-restore-script.utils';

describe('restore script', () => {
  it('gives restored folders the owner and mode of the backup', () => {
    const helper = /^dir_attributes\(\) \{[\s\S]*?^\}$/m.exec(buildRestoreScript(restoreInput))?.[0] ?? '';
    // drwxrws--T of 999:998 as restic lists it.
    const node = JSON.stringify({
      name: 'x',
      type: 'dir',
      uid: 999,
      gid: 998,
      mode: 2147483648 + 4194304 + 1048576 + 504,
    });
    const script = `SNAP=s; r() { printf '%s\\n' '{"paths":[]}' '${node}'; }; chown() { echo "chown $*"; }; chmod() { echo "chmod $*"; }; guarded() { "$@"; }
${helper}
dir_attributes /a /b`;

    expect(spawnSync('bash', ['-c', script], { encoding: 'utf-8' }).stdout).toBe(
      'chown 999:998 -- /b\nchmod 3770 -- /b\n',
    );
  });

  it('compares the system before a server restore changes anything', () => {
    const script = buildRestoreScript({ ...restoreInput, scope: 'server' });

    expect(script.indexOf('os_mismatch') === -1 && script.indexOf('die 33')).toBeGreaterThan(0);
    expect(script.indexOf('die 33')).toBeLessThan(script.indexOf('Stopping the services'));
  });
});
