import { spawnSync } from 'node:child_process';

import { backupInput } from '../../testing/backup-script-inputs.testing';
import { buildTargetEnv } from '../backup-target.utils';

import { quoteLines } from './backup-quote.utils';
import { buildBackupRunScript } from './backup-run-script.utils';

describe('quoted lists', () => {
  it('keeps lists, keys and passwords exactly as they are', () => {
    const entries = ['/srv/a b', "/srv/it's", '/srv/$HOME', '/srv/end '];
    const run = (script: string) => spawnSync('bash', ['-c', script], { encoding: 'utf-8' }).stdout;

    expect(run(`printf '%s\\n' ${quoteLines(entries)}`)).toBe(`${entries.join('\n')}\n`);

    const privateKey = '-----BEGIN KEY-----\nabc\n-----END KEY-----';
    const env = buildTargetEnv({
      type: 'sftp',
      config: { host: 'h', username: 'u', hostKeys: ['ssh-ed25519 AAAA', 'ssh-rsa BBBB'] },
      credentials: { privateKey, password: " p'w " },
    });

    expect(run(`${env}printf '%s|%s|%s' "$T_KEY" "$T_PASS_PLAIN" "$T_HOST_KEYS"`)).toBe(
      `${privateKey}| p'w |ssh-ed25519 AAAA\nssh-rsa BBBB`,
    );
    expect(buildBackupRunScript(backupInput)).toContain("'/proc/*\n/sys/*\n");
  });
});
