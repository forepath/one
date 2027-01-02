import { parseUpdateManagerHistory } from './update-manager-history.utils';

describe('parseUpdateManagerHistory', () => {
  it('parses the apt history log newest first', () => {
    const entries = parseUpdateManagerHistory(
      [
        '@@apt-history',
        '',
        'Start-Date: 2026-09-30  14:05:50',
        'Commandline: apt-get install curl',
        'Install: curl:amd64 (8.5.0), libcurl4:amd64 (8.5.0, automatic)',
        'End-Date: 2026-09-30  14:05:52',
        '',
        'Start-Date: 2026-10-01  10:00:00',
        'Commandline: apt-get upgrade',
        'Upgrade: openssl:amd64 (3.0.1, 3.0.2)',
        'Remove: foo:amd64 (1.0)',
        'End-Date: 2026-10-01  10:00:05',
        '@@end',
      ].join('\n'),
    );

    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual(
      expect.objectContaining({ id: 'apt-0', command: 'apt-get upgrade', upgraded: 1, removed: 1, installed: 0 }),
    );
    expect(entries[1]).toEqual(expect.objectContaining({ installed: 2, command: 'apt-get install curl' }));
    expect(entries[1].startedAt).toMatch(/^2026-09-30T/);
  });

  it('parses the dnf history table', () => {
    const entries = parseUpdateManagerHistory(
      [
        '@@dnf-history',
        'ID     | Command line             | Date and time    | Action(s)      | Altered',
        '-------------------------------------------------------------------------------',
        '     4 | -y remove --noautoremove | 2026-12-21 07:31 | Removed        |    3 EE',
        '     3 | -y upgrade --security -- | 2026-12-21 07:31 | Upgrade        |   21',
        '@@end',
      ].join('\n'),
    );

    expect(entries).toEqual([
      expect.objectContaining({ id: 'dnf-4', removed: 3, actions: 'Removed' }),
      expect.objectContaining({ id: 'dnf-3', upgraded: 21 }),
    ]);
    expect(parseUpdateManagerHistory('@@end')).toEqual([]);
  });
});
