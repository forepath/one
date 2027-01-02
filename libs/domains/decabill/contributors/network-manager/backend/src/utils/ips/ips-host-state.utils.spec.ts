import { parseIpsHostState } from './ips-host-state.utils';

describe('parseIpsHostState', () => {
  const output = [
    '@@installed\nyes\n@@own\nno\n@@version\n1.0.2\n@@active\nyes\n@@epoch\n1234',
    `@@hash\n# decabill-hash ${'a'.repeat(32)}\n@@table\nyes\n@@source\n198.51.100.7\n@@sources\n198.51.100.8\nnonsense`,
    '@@jails\nsshd, decabill-manual, decabill-sshd',
    '@@services\nsshd yes -\nnginx-auth yes /var/log/nginx/*error.log\nvsftpd yes /etc/passwd\nother yes -',
    '@@offset\n+0200\n@@blocked',
    'jail decabill-manual 0 1 1 ',
    '2001:db8::9  2026-12-31 11:25:26 + -1 = 9999-12-31 23:59:59',
    'jail decabill-sshd 9 1 4 ',
    '203.0.113.50  2026-12-31 11:25:21 + 3600 = 2026-12-31 12:25:21',
    '@@end',
  ].join('\n');

  it('reads service, jails and blocked addresses in UTC', () => {
    expect(parseIpsHostState(output)).toEqual({
      installed: true,
      ownInstall: false,
      version: '1.0.2',
      active: true,
      epoch: '1234',
      hash: 'a'.repeat(32),
      tableLoaded: true,
      source: '198.51.100.7',
      sources: ['198.51.100.8'],
      foreignJails: ['sshd'],
      services: [
        { key: 'sshd', present: true, logPath: null },
        { key: 'nginx-auth', present: true, logPath: '/var/log/nginx/*error.log' },
        // A path the host made up never reaches the jail file.
        { key: 'vsftpd', present: true, logPath: null },
      ],
      jails: [
        { key: 'manual', totalFailed: 0, currentlyBlocked: 1, totalBlocked: 1 },
        { key: 'sshd', totalFailed: 9, currentlyBlocked: 1, totalBlocked: 4 },
      ],
      blocked: [
        { address: '2001:db8::9', protection: 'manual', since: '2026-12-31T09:25:26.000Z', until: null },
        {
          address: '203.0.113.50',
          protection: 'sshd',
          since: '2026-12-31T09:25:21.000Z',
          until: '2026-12-31T10:25:21.000Z',
        },
      ],
    });
  });

  it('is empty for a server without Fail2Ban', () => {
    expect(parseIpsHostState('@@installed\nno\n@@active\nno\n@@end')).toEqual(
      expect.objectContaining({ installed: false, active: false, tableLoaded: false, blocked: [], jails: [] }),
    );
  });
});
