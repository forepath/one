import { spawnSync } from 'node:child_process';

import { hostKeyFingerprints } from './backup-host-keys.utils';
import { buildTargetEnv, isSameSftpServer, targetAddress, targetLocation } from './backup-target.utils';

describe('backup targets', () => {
  it('survives shell evaluation unchanged and keeps secrets out of the config', () => {
    const password = `a'b"c$(id)\`x\`\\`;
    const env = buildTargetEnv(
      { type: 'ftps', config: { host: 'h', username: 'u', implicitTls: true }, credentials: { password } },
      { path: 'decabill-backups/i/s', password: 'set' },
    );
    const result = spawnSync(
      'bash',
      ['-c', `${env}printf '%s|%s|%s' "$T_PASS_PLAIN" "$RESTIC_REPOSITORY" "$RCLONE_CONFIG_T_PORT"`],
      {
        encoding: 'utf-8',
      },
    );

    expect(result.stdout).toBe(`${password}|rclone:T:decabill-backups/i/s|990`);
    expect(env).toContain('RCLONE_CONFIG_T_TLS=');
  });

  it('builds locations per type', () => {
    expect(targetLocation({ type: 's3', config: { bucket: 'b', path: '/p/' } }, 'f')).toBe('T:b/p/f');
    expect(targetLocation({ type: 'sftp', config: { path: '/data/' } }, 'f')).toBe('T:/data/f');
    expect(targetLocation({ type: 'webdav', config: {} }, 'f')).toBe('T:f');
  });

  it('knows an SFTP server by host and port only', () => {
    const before = { host: 'Backup.example.org', path: '/a', username: 'u' };

    expect(isSameSftpServer(before, { host: 'backup.example.org', port: 22, path: '/b', username: 'x' })).toBe(true);
    expect(isSameSftpServer(before, { ...before, port: 23 })).toBe(false);
    expect(isSameSftpServer(before, { ...before, host: 'other.example.org' })).toBe(false);
  });

  it('notices another address and shows host key fingerprints', () => {
    expect(targetAddress({ host: 'a' })).not.toBe(targetAddress({ host: 'b' }));
    expect(targetAddress({ endpoint: 'https://a' })).not.toBe(targetAddress({ endpoint: 'http://a' }));
    expect(hostKeyFingerprints(['ssh-ed25519 AAAA'])[0]).toMatch(/SHA256:/);
  });
});
