import { spawnSync } from 'node:child_process';

import { NETWORK_DETECT_SCRIPT } from './network-detect.constants';

describe('NETWORK_DETECT_SCRIPT', () => {
  it('probes firewalld once through systemd (firewall-cmd --state blocks ~10 s while firewalld is stopped)', () => {
    expect(NETWORK_DETECT_SCRIPT).not.toContain('firewall-cmd --state');
    expect(NETWORK_DETECT_SCRIPT.match(/systemctl is-active --quiet firewalld/g)).toHaveLength(1);
  });

  it('is a valid read-only bash script', () => {
    const result = spawnSync('bash', ['-n'], { input: NETWORK_DETECT_SCRIPT, encoding: 'utf-8' });

    if (!result.error) expect(result.status).toBe(0);

    expect(NETWORK_DETECT_SCRIPT).not.toMatch(
      /\b(ufw (allow|deny|enable|disable|delete)|--add-|--remove-|ip (addr|route) (add|del|replace))\b/,
    );
  });
});
