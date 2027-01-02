import { FRESHCLAM_DEFAULT_CHECKS } from '../constants/antivirus-parse.constants';

import {
  isIncompleteRecord,
  parseAntivirusFindings,
  parseAntivirusQuarantine,
  parseAntivirusStatus,
  parseFindingLine,
} from './antivirus-parse.utils';

const b64 = (value: string) => Buffer.from(value, 'utf-8').toString('base64');
const SCAN_A = '3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
const SCAN_B = '4f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';

describe('antivirus-parse.utils', () => {
  it('parses the status report', () => {
    const stdout = [
      'noise',
      '@@status',
      'installed=1',
      `engine=${b64('ClamAV 1.0.7/27500/Mon Dec 15 08:21:00 2026\n')}`,
      `db_main=${b64('Build time: 16 Sep 2021 08:32 -0400\nVersion: 62\nSignatures: 6647427\n')} 1765000000`,
      `db_daily=${b64('Build time: 15 Dec 2026 07:20 -0500\nVersion: 27500\nSignatures: 2070943\n')} 1766000000`,
      'clamd_unit=clamav-daemon',
      'clamd_active=1',
      'freshclam_unit=clamav-freshclam',
      'freshclam_active=1',
      'checks=24',
      'scanner_mode=daemon',
      'mem_kb=3900000',
      'schedule=frequency=weekly;time=02:30;weekday=6;',
      'timer_active=1',
      `scheduled_paths=${b64('/srv\n/home\n')}`,
      'quarantine=2',
      '@@scans',
      `scan ${SCAN_A} scheduled 1766000000 exited 1 3 120`,
      `scan ${SCAN_B} manual 1766000100 running - - -`,
      'scan bad manual 1 exited 0 0 0',
      '@@end',
    ].join('\n');
    const report = parseAntivirusStatus(stdout);

    expect(report.status).toEqual({
      installed: true,
      engineVersion: '1.0.7',
      databases: [
        expect.objectContaining({ name: 'main', version: '62', signatures: 6647427 }),
        expect.objectContaining({
          name: 'daily',
          version: '27500',
          signatures: 2070943,
          updatedAt: new Date(1766000000 * 1000).toISOString(),
        }),
      ],
      daemonUnit: 'clamav-daemon',
      daemonActive: true,
      updaterUnit: 'clamav-freshclam',
      updaterActive: true,
      checksPerDay: 24,
      scannerMode: 'daemon',
      memoryTotalBytes: 3900000 * 1024,
      schedule: { frequency: 'weekly', time: '02:30', weekday: 6, paths: ['/srv', '/home'], timerActive: true },
      quarantineCount: 2,
    });
    expect(report.scans).toEqual([
      {
        id: SCAN_A,
        kind: 'scheduled',
        startedAt: new Date(1766000000 * 1000),
        state: 'exited',
        exitCode: 1,
        infectedFiles: 3,
        scannedFiles: 120,
      },
      {
        id: SCAN_B,
        kind: 'manual',
        startedAt: new Date(1766000100 * 1000),
        state: 'running',
        exitCode: null,
        infectedFiles: null,
        scannedFiles: null,
      },
    ]);
  });

  it('reports the freshclam default checks when Checks is not set (EL images)', () => {
    const installed = parseAntivirusStatus(['@@status', 'installed=1', 'freshclam_active=1', '@@end'].join('\n'));
    const missing = parseAntivirusStatus(['@@status', 'installed=0', '@@end'].join('\n'));

    expect(installed.status.checksPerDay).toBe(FRESHCLAM_DEFAULT_CHECKS);
    expect(missing.status.checksPerDay).toBeNull();
  });

  it('falls back on missing or hostile values', () => {
    const report = parseAntivirusStatus(
      [
        '@@status',
        'installed=0',
        'clamd_unit=x;reboot',
        'schedule=frequency=hourly;time=99:99;',
        'scheduled_paths=%%%',
      ].join('\n'),
    );

    expect(report.status.installed).toBe(false);
    expect(report.status.daemonUnit).toBeNull();
    expect(report.status.engineVersion).toBeNull();
    expect(report.status.schedule).toEqual({
      frequency: 'off',
      time: '03:00',
      weekday: 1,
      paths: [],
      timerActive: false,
    });
    expect(report.scans).toEqual([]);
    expect(parseAntivirusStatus(undefined).status.installed).toBe(false);
  });

  it('parses findings with paths containing separators and sanitizes signatures', () => {
    expect(parseFindingLine('/a/b: c.txt: Win.Test.EICAR_HDB-1 FOUND')).toEqual({
      path: '/a/b: c.txt',
      signature: 'Win.Test.EICAR_HDB-1',
    });
    expect(parseFindingLine('/a: Odd<sig> FOUND')).toEqual({ path: '/a', signature: 'Odd_sig_' });
    expect(parseFindingLine('relative: Sig FOUND')).toBeNull();
    expect(parseFindingLine('/a: Sig OK')).toBeNull();

    expect(parseFindingLine('/a\tb: Sig FOUND')).toBeNull();
    expect(parseFindingLine('/a\u001b[31m: Sig FOUND')).toBeNull();

    const stdout = [
      `f ${b64('/x: Sig-1 FOUND')} - 2049:1234`,
      // Previous line is an unfinished path: a file name with a line break forged this record.
      `f ${b64('/etc/passwd: Eicar FOUND')} ${b64('/home/u/x')} 2049:99`,
      // Previous line is a complete record: kept, but without identity it cannot be handled.
      `f ${b64('/y: Sig-2 FOUND')} ${b64('/x: Sig-1 FOUND')} -`,
      'garbage',
      '@@count 7',
    ].join('\n');

    expect(parseAntivirusFindings(stdout)).toEqual({
      findings: [
        { path: '/x', signature: 'Sig-1', identity: '2049:1234' },
        { path: '/y', signature: 'Sig-2', identity: null },
      ],
      total: 7,
      rejected: 1,
    });
  });

  it('tells complete records from unfinished file names', () => {
    expect(isIncompleteRecord('/home/u/x')).toBe(true);
    expect(isIncompleteRecord('/home/u/x: y')).toBe(true);
    expect(isIncompleteRecord('/home/u/x: Access denied. ERROR')).toBe(false);
    expect(isIncompleteRecord('/home/u/x: Win.Test FOUND')).toBe(false);
    expect(isIncompleteRecord('WARNING: something')).toBe(false);
    expect(isIncompleteRecord('')).toBe(false);
  });

  it('parses the quarantine listing, newest first', () => {
    const entries = parseAntivirusQuarantine(
      [
        `q ${SCAN_A} ${b64('/old')} ${b64('Sig-1')} 1700000000 10`,
        `q ${SCAN_B} ${b64('/new')} ${b64('bad sig!')} 1800000000 20`,
        'q not-a-uuid - - 0 0',
      ].join('\n'),
    );

    expect(entries).toEqual([
      {
        id: SCAN_B,
        path: '/new',
        signature: null,
        quarantinedAt: new Date(1800000000 * 1000).toISOString(),
        sizeBytes: 20,
      },
      {
        id: SCAN_A,
        path: '/old',
        signature: 'Sig-1',
        quarantinedAt: new Date(1700000000 * 1000).toISOString(),
        sizeBytes: 10,
      },
    ]);
  });
});
