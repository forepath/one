import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

import { ANTIVIRUS_BUSY_EXIT } from '../constants/antivirus-script-parts.constants';
import { ANTIVIRUS_SCAN_RUNNER_SCRIPT } from '../constants/antivirus-setup-scripts.constants';
import {
  bashAvailable,
  bashSyntaxError,
  createScannerHost,
  ENTRY_ID,
  fileIdentity,
  runInRoot,
  SCAN_ID,
} from '../testing/antivirus-host.testing';

import {
  buildAntivirusDeleteFileScript,
  buildAntivirusDeleteQuarantinedScript,
  buildAntivirusQuarantineListScript,
  buildAntivirusQuarantineScript,
  buildAntivirusRestoreScript,
} from './antivirus-file-scripts.utils';
import { parseAntivirusFindings, parseAntivirusStatus } from './antivirus-parse.utils';
import {
  antivirusScheduleOnCalendar,
  buildAntivirusCancelScanScript,
  buildAntivirusChecksPerDayScript,
  buildAntivirusCleanupScript,
  buildAntivirusFindingsScript,
  buildAntivirusManualScanCommand,
  buildAntivirusScannerModeScript,
  buildAntivirusScheduleScript,
  buildAntivirusStatusScript,
  buildAntivirusUpdateSignaturesScript,
} from './antivirus-scripts.utils';
import {
  buildAntivirusDisableScheduleScript,
  buildAntivirusInstallScript,
  buildAntivirusUninstallScript,
} from './antivirus-setup-scripts.utils';

describe('antivirus-scripts.utils', () => {
  it('builds syntactically valid scripts', () => {
    const scripts = [
      ANTIVIRUS_SCAN_RUNNER_SCRIPT,
      buildAntivirusInstallScript({ scannerMode: 'auto', mirrorUrl: 'https://mirror.example.com/clamav' }),
      buildAntivirusInstallScript({ scannerMode: 'on-demand' }),
      buildAntivirusUninstallScript(),
      buildAntivirusDisableScheduleScript(),
      buildAntivirusStatusScript(),
      buildAntivirusFindingsScript(SCAN_ID),
      buildAntivirusManualScanCommand(SCAN_ID, ['/home', '/var/www']),
      buildAntivirusCancelScanScript(SCAN_ID, 'manual'),
      buildAntivirusCancelScanScript(SCAN_ID, 'scheduled'),
      buildAntivirusCleanupScript(30),
      buildAntivirusUpdateSignaturesScript(),
      buildAntivirusChecksPerDayScript(12),
      buildAntivirusScannerModeScript('daemon'),
      buildAntivirusScannerModeScript('on-demand'),
      buildAntivirusScheduleScript({ frequency: 'weekly', time: '03:30', weekday: 7, paths: ['/srv'] }),
      buildAntivirusScheduleScript({ frequency: 'off', time: '03:30', weekday: 1, paths: [] }),
      buildAntivirusQuarantineScript({
        entryId: ENTRY_ID,
        path: '/tmp/x',
        signature: 'Eicar-Signature',
        identity: '1:2',
      }),
      buildAntivirusRestoreScript(ENTRY_ID),
      buildAntivirusDeleteQuarantinedScript(ENTRY_ID),
      buildAntivirusDeleteFileScript({ path: '/tmp/x', identity: '1:2' }),
      buildAntivirusQuarantineListScript(),
    ];

    for (const script of scripts) {
      expect(bashSyntaxError(script)).toBeNull();
    }
  });

  it('quotes manual scan paths and refuses invalid ids', () => {
    expect(buildAntivirusManualScanCommand(SCAN_ID, ['/srv/a b'])).toContain("'/srv/a b'");
    expect(() => buildAntivirusManualScanCommand('not-a-uuid', ['/'])).toThrow();
    expect(() => buildAntivirusFindingsScript('../../etc/passwd')).toThrow();
    expect(() => buildAntivirusRestoreScript('x; reboot')).toThrow();
    expect(() => buildAntivirusDeleteFileScript({ path: '/x', identity: "1:2'; reboot" })).toThrow();
  });

  it('maps schedules to OnCalendar', () => {
    expect(antivirusScheduleOnCalendar({ frequency: 'off', time: '03:00', weekday: 1, paths: [] })).toBeNull();
    expect(antivirusScheduleOnCalendar({ frequency: 'daily', time: '03:00', weekday: 1, paths: [] })).toBe(
      '*-*-* 03:00:00',
    );
    expect(antivirusScheduleOnCalendar({ frequency: 'weekly', time: '22:15', weekday: 7, paths: [] })).toBe(
      'Sun *-*-* 22:15:00',
    );
  });

  describe('on a host (bash with stubbed scanner)', () => {
    let root: string;

    beforeEach(() => (root = createScannerHost()));

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('runs a manual scan, then reports it through the status and findings scripts', () => {
      if (!bashAvailable()) return;

      const runsDir = join(root, 'state', 'antivirus', 'runs');
      const scan = runInRoot(root, buildAntivirusManualScanCommand(SCAN_ID, [root]));

      expect(scan.status).toBe(1);
      expect(scan.stdout).toContain('@@scanner clamscan');
      expect(readFileSync(join(runsDir, `${SCAN_ID}.meta`), 'utf-8')).toContain('kind=manual');

      // The detached runner writes the log and exit files; emulate it.
      writeFileSync(join(runsDir, `${SCAN_ID}.log`), scan.stdout);
      writeFileSync(join(runsDir, `${SCAN_ID}.exit`), '1\n');

      const status = parseAntivirusStatus(runInRoot(root, buildAntivirusStatusScript()).stdout);

      expect(status.status.installed).toBe(true);
      expect(status.status.engineVersion).toBe('1.4.3');
      expect(status.scans).toEqual([
        expect.objectContaining({
          id: SCAN_ID,
          kind: 'manual',
          state: 'exited',
          exitCode: 1,
          infectedFiles: 2,
          scannedFiles: 42,
        }),
      ]);

      const findings = parseAntivirusFindings(runInRoot(root, buildAntivirusFindingsScript(SCAN_ID)).stdout);

      expect(findings.total).toBe(2);
      // The files do not exist: no identity, so they cannot be handled.
      expect(findings.findings).toEqual([
        { path: '/srv/www/upload/eicar.com', signature: 'Win.Test.EICAR_HDB-1', identity: null },
        { path: '/srv/www/odd: name.txt', signature: 'Eicar-Signature', identity: null },
      ]);
    });

    it('refuses a manual scan while another scan unit runs', () => {
      if (!bashAvailable()) return;

      writeFileSync(
        join(root, 'bin', 'systemctl'),
        '#!/bin/bash\n[ "$1" = list-units ] && echo "decabill-antivirus-scheduled.service loaded active running x"\nexit 0\n',
      );

      const scan = runInRoot(root, buildAntivirusManualScanCommand(SCAN_ID, [root]));

      expect(scan.status).toBe(ANTIVIRUS_BUSY_EXIT);
      expect(scan.stdout).toContain('Another scan is running');
    });

    it('survives pipefail with large outputs (no early-exit readers that would SIGPIPE the writer)', () => {
      if (!bashAvailable()) return;

      const file = join(root, 'eicar.com');

      writeFileSync(file, 'X5O!P%@AP');
      // The rescan reports the file first, then floods the pipe (the old `| grep -q` closed it early: exit 141).
      writeFileSync(
        join(root, 'bin', 'clamscan'),
        [
          '#!/bin/bash',
          'if [ "$1" = --version ]; then echo "ClamAV 1.4.3/27500/x"; seq 1 200000; exit 0; fi',
          'echo "$2: Eicar-Signature FOUND"',
          'seq 1 200000',
          'exit 1',
        ].join('\n'),
      );
      writeFileSync(
        join(root, 'bin', 'systemctl'),
        [
          '#!/bin/bash',
          'if [ "$1" = list-units ]; then echo "decabill-antivirus-scheduled.service loaded active running x"; seq 1 200000; fi',
          'exit 3',
        ].join('\n'),
      );

      const pipefail = ['-o', 'pipefail'];
      const remove = runInRoot(
        root,
        buildAntivirusDeleteFileScript({ path: file, identity: fileIdentity(file) }),
        {},
        pipefail,
      );

      expect(remove.stdout).toContain('@@deleted');
      expect(existsSync(file)).toBe(false);

      const busy = runInRoot(root, buildAntivirusManualScanCommand(SCAN_ID, [root]), {}, pipefail);

      expect(busy.status).toBe(ANTIVIRUS_BUSY_EXIT);

      const status = runInRoot(root, buildAntivirusStatusScript(), {}, pipefail);

      expect(status.status).toBe(0);
      expect(parseAntivirusStatus(status.stdout).status.engineVersion).toBe('1.4.3');
    });
  });
});
