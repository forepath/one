import { spawnSync } from 'node:child_process';

import { backupInput, RUN } from '../../testing/backup-script-inputs.testing';

import { buildBackupTargetTestScript } from './backup-host-script.utils';
import { buildBackupRunScript } from './backup-run-script.utils';

describe('helpers of every script', () => {
  it.each([
    [['ssh-ed25519 A'], 'ssh-ed25519'],
    [['ssh-rsa A'], 'rsa-sha2-256 rsa-sha2-512 ssh-rsa'],
    [
      ['ssh-ed25519 A', 'ssh-rsa B', 'ecdsa-sha2-nistp256 C', 'ssh-rsa D'],
      'ecdsa-sha2-nistp256 rsa-sha2-256 rsa-sha2-512 ssh-rsa ssh-ed25519',
    ],
    [['sk-ssh-ed25519@openssh.com A'], 'sk-ssh-ed25519@openssh.com'],
  ])('negotiates only the types of the stored host keys %j', (keys, algorithms) => {
    const scripts = [buildBackupTargetTestScript(RUN, 'T:a/b'), buildBackupRunScript(backupInput)];

    for (const script of scripts) {
      const helper = /^host_key_algorithms\(\) \{[\s\S]*?\}'; \}$/m.exec(script)?.[0] ?? '';
      const input = `${keys.join('\n')}\n`;

      expect(
        spawnSync('bash', ['-c', `${helper}\nhost_key_algorithms`], { encoding: 'utf-8', input }).stdout.trim(),
      ).toBe(algorithms);
      expect(script).toContain('export RCLONE_CONFIG_T_HOST_KEY_ALGORITHMS');
    }
  });

  it.each(['ssh: handshake failed: knownhosts: key mismatch', 'ssh: no common algorithm for host key; we offered: []'])(
    'reports a changed or missing host key: %s',
    (message) => {
      const helper = /^target_error\(\) \{[\s\S]*?^\}$/m.exec(buildBackupTargetTestScript(RUN, 'T:a/b'))?.[0] ?? '';
      const script = `die() { exit "$1"; }\n${helper}\ntarget_error "$F" 1 other`;
      const run = spawnSync('bash', ['-c', `F=$(mktemp); cat > "$F"; trap 'rm -f "$F"' EXIT\n${script}`], {
        encoding: 'utf-8',
        input: message,
      });

      expect(run.status).toBe(24);
    },
  );
});
