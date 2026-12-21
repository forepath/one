import { spawnSync } from 'child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { parseAntivirusFindings, parseAntivirusQuarantine, parseAntivirusStatus } from './antivirus-parse.utils';
import {
  ANTIVIRUS_BUSY_EXIT,
  ANTIVIRUS_FILE_EXIT,
  ANTIVIRUS_READY_MARKER,
  ANTIVIRUS_SCAN_RUNNER_SCRIPT,
  antivirusScheduleOnCalendar,
  buildAntivirusCancelScanScript,
  buildAntivirusChecksPerDayScript,
  buildAntivirusCleanupScript,
  buildAntivirusDeleteFileScript,
  buildAntivirusDeleteQuarantinedScript,
  buildAntivirusDisableScheduleScript,
  buildAntivirusFindingsScript,
  buildAntivirusInstallScript,
  buildAntivirusManualScanCommand,
  buildAntivirusQuarantineListScript,
  buildAntivirusQuarantineScript,
  buildAntivirusRestoreScript,
  buildAntivirusScannerModeScript,
  buildAntivirusScheduleScript,
  buildAntivirusStatusScript,
  buildAntivirusUninstallScript,
  buildAntivirusUpdateSignaturesScript,
} from './antivirus-scripts.utils';

const SCAN_ID = '3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
const ENTRY_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function bashAvailable(): boolean {
  return !spawnSync('bash', ['-c', 'true']).error;
}

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

/** Moves the Decabill host paths of a script into a temporary root. */
function relocate(root: string, script: string): string {
  return script
    .replaceAll('/var/lib/decabill', join(root, 'state'))
    .replaceAll('/etc/decabill', join(root, 'etc'))
    .replaceAll('/usr/local/lib/decabill', join(root, 'lib'));
}

function runInRoot(root: string, script: string, env: Record<string, string> = {}, bashOptions: string[] = []) {
  return spawnSync('bash', [...bashOptions, '-c', relocate(root, script)], {
    encoding: 'utf-8',
    env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH ?? ''}`, ...env },
  });
}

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

  it('installs per package manager with the package lock, the private mirror and the ready marker', () => {
    const script = buildAntivirusInstallScript({ scannerMode: 'auto', mirrorUrl: 'https://mirror.example.com' });

    expect(script).toContain('flock -w');
    expect(script).toContain('pkg_install clamav clamav-daemon clamav-freshclam');
    expect(script).toContain('pkg_install clamav clamd clamav-update');
    expect(script).toContain('epel-release');
    expect(script).toContain('antivirus_can_scan_system');
    expect(script).toContain("MIRROR='https://mirror.example.com'");
    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain(ANTIVIRUS_READY_MARKER);
    expect(script).toContain(`[ "\${MEM_KB:-0}" -ge 3145728 ] && MODE=daemon`);
    expect(buildAntivirusInstallScript({ scannerMode: 'auto' })).toContain("MIRROR=''");
  });

  it('always keeps the quarantine on uninstall', () => {
    const script = buildAntivirusUninstallScript();

    expect(script).not.toContain('rm -rf /var/lib/decabill/antivirus\n');
    expect(script).toContain('rmdir /var/lib/decabill/antivirus/quarantine');
  });

  it('never puts file paths unencoded into quarantine and delete scripts', () => {
    const hostile = "/tmp/evil'; rm -rf / #$(reboot)";

    for (const script of [
      buildAntivirusQuarantineScript({
        entryId: ENTRY_ID,
        path: hostile,
        signature: 'Eicar-Signature',
        identity: '1:2',
      }),
      buildAntivirusDeleteFileScript({ path: hostile, identity: '1:2' }),
    ]) {
      expect(script).not.toContain('rm -rf / #');
      expect(script).not.toContain('$(reboot)');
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
    /** `device:inode` of a file, as the host scripts compute it. */
    const identity = (path: string) => spawnSync('stat', ['-c', '%d:%i', path], { encoding: 'utf-8' }).stdout.trim();

    beforeEach(() => {
      root = realpathSync(mkdtempSync(join(tmpdir(), 'decabill-av-')));
      spawnSync('mkdir', ['-p', join(root, 'bin'), join(root, 'lib', 'antivirus'), join(root, 'etc', 'antivirus')]);
      // Fake clamscan: a scan reports two infected files and the summary (exit 1); `--no-summary <file>` (the rescan
      // before an action) reports files containing the EICAR prefix.
      writeFileSync(
        join(root, 'bin', 'clamscan'),
        [
          '#!/bin/bash',
          'if [ "$1" = --version ]; then echo "ClamAV 1.4.3/27500/Mon Dec 15 08:21:00 2026"; exit 0; fi',
          'if [ "$1" = --no-summary ]; then',
          '  if grep -q X5O "$2" 2> /dev/null; then echo "$2: Eicar-Signature FOUND"; exit 1; fi',
          '  echo "$2: OK"; exit 0',
          'fi',
          'echo "/srv/www/upload/eicar.com: Win.Test.EICAR_HDB-1 FOUND"',
          'echo "/srv/www/odd: name.txt: Eicar-Signature FOUND"',
          'echo "----------- SCAN SUMMARY -----------"',
          'echo "Scanned files: 42"',
          'echo "Infected files: 2"',
          'exit 1',
        ].join('\n'),
      );
      writeFileSync(join(root, 'bin', 'systemctl'), '#!/bin/bash\nexit 3\n');
      writeFileSync(join(root, 'bin', 'nice'), '#!/bin/bash\nshift 2\nexec "$@"\n');
      chmodSync(join(root, 'bin', 'clamscan'), 0o755);
      chmodSync(join(root, 'bin', 'systemctl'), 0o755);
      chmodSync(join(root, 'bin', 'nice'), 0o755);
      writeFileSync(join(root, 'lib', 'antivirus', 'scan.sh'), relocate(root, ANTIVIRUS_SCAN_RUNNER_SCRIPT));
      chmodSync(join(root, 'lib', 'antivirus', 'scan.sh'), 0o700);
    });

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

    it('drops a record forged by a file name with a line break and never touches the victim', () => {
      if (!bashAvailable()) return;

      const runsDir = join(root, 'state', 'antivirus', 'runs');
      const victim = join(root, 'victim');

      writeFileSync(victim, 'important');
      spawnSync('mkdir', ['-p', runsDir]);
      // clamscan prints the name `<root>/up/x\n<victim>` unescaped: the second line looks like a finding of the victim.
      writeFileSync(
        join(runsDir, `${SCAN_ID}.log`),
        `${root}/up/x\n${victim}: Eicar-Signature FOUND\nInfected files: 1\n`,
      );

      const parsed = parseAntivirusFindings(runInRoot(root, buildAntivirusFindingsScript(SCAN_ID)).stdout);

      expect(parsed.findings).toEqual([]);
      expect(parsed.rejected).toBe(1);

      // Even with the record forced through, the rescan refuses the clean file.
      const remove = runInRoot(root, buildAntivirusDeleteFileScript({ path: victim, identity: identity(victim) }));

      expect(remove.status).toBe(ANTIVIRUS_FILE_EXIT.notInfected);
      expect(readFileSync(victim, 'utf-8')).toBe('important');
    });

    it('refuses paths through a symlinked folder, changed files and system locations', () => {
      if (!bashAvailable()) return;

      const realDir = join(root, 'real');
      const file = join(realDir, 'eicar.com');

      spawnSync('mkdir', ['-p', realDir]);
      writeFileSync(file, 'X5O!P%@AP');
      spawnSync('ln', ['-s', realDir, join(root, 'linkdir')]);

      const viaLink = runInRoot(
        root,
        buildAntivirusDeleteFileScript({ path: join(root, 'linkdir', 'eicar.com'), identity: identity(file) }),
      );

      expect(viaLink.status).toBe(ANTIVIRUS_FILE_EXIT.unsafe);
      expect(existsSync(file)).toBe(true);

      spawnSync('ln', ['-s', file, join(root, 'link')]);
      expect(
        runInRoot(root, buildAntivirusDeleteFileScript({ path: join(root, 'link'), identity: identity(file) })).status,
      ).toBe(ANTIVIRUS_FILE_EXIT.unsafe);
      expect(runInRoot(root, buildAntivirusDeleteFileScript({ path: file, identity: '1:2' })).status).toBe(
        ANTIVIRUS_FILE_EXIT.changed,
      );
      expect(runInRoot(root, buildAntivirusDeleteFileScript({ path: '/etc/hostname', identity: '1:2' })).status).toBe(
        ANTIVIRUS_FILE_EXIT.protected,
      );
      expect(
        runInRoot(root, buildAntivirusDeleteFileScript({ path: join(root, 'gone'), identity: '1:2' })).status,
      ).toBe(ANTIVIRUS_FILE_EXIT.missing);
      expect(existsSync(file)).toBe(true);
      expect(
        runInRoot(root, buildAntivirusDeleteFileScript({ path: file, identity: identity(file) })).stdout,
      ).toContain('@@deleted');
      expect(existsSync(file)).toBe(false);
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
        buildAntivirusDeleteFileScript({ path: file, identity: identity(file) }),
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

    it('quarantines, lists and restores, but never through a symlinked folder or into system locations', () => {
      if (!bashAvailable()) return;

      const dir = join(root, 'a');
      const target = join(dir, "infected 'file'.bin");

      spawnSync('mkdir', ['-p', dir, join(root, 'elsewhere')]);
      writeFileSync(target, 'X5O!P%@AP');
      chmodSync(target, 0o640);

      const quarantine = runInRoot(
        root,
        buildAntivirusQuarantineScript({
          entryId: ENTRY_ID,
          path: target,
          signature: 'Eicar-Signature',
          identity: identity(target),
        }).replace('chown root:root', 'true'),
      );

      expect(quarantine.stdout).toContain('@@quarantined');
      expect(existsSync(target)).toBe(false);
      expect(parseAntivirusQuarantine(runInRoot(root, buildAntivirusQuarantineListScript()).stdout)).toEqual([
        expect.objectContaining({ id: ENTRY_ID, path: target, signature: 'Eicar-Signature', sizeBytes: 9 }),
      ]);

      // The folder was swapped for a symlink: restoring would write elsewhere.
      spawnSync('mv', [dir, join(root, 'a-old')]);
      spawnSync('ln', ['-s', join(root, 'elsewhere'), dir]);
      expect(runInRoot(root, buildAntivirusRestoreScript(ENTRY_ID)).status).toBe(ANTIVIRUS_FILE_EXIT.unsafe);
      expect(existsSync(join(root, 'elsewhere', "infected 'file'.bin"))).toBe(false);

      // Back to a real folder: the restore works.
      spawnSync('rm', [dir]);
      spawnSync('mv', [join(root, 'a-old'), dir]);
      expect(runInRoot(root, buildAntivirusRestoreScript(ENTRY_ID)).stdout).toContain('@@restored');
      expect(readFileSync(target, 'utf-8')).toBe('X5O!P%@AP');
      expect(runInRoot(root, buildAntivirusRestoreScript(ENTRY_ID)).status).toBe(ANTIVIRUS_FILE_EXIT.missing);

      // A quarantine entry pointing into a system folder is never restored.
      const quarantineDir = join(root, 'state', 'antivirus', 'quarantine');

      writeFileSync(join(quarantineDir, `${ENTRY_ID}.bin`), 'x');
      writeFileSync(
        join(quarantineDir, `${ENTRY_ID}.meta`),
        `path=${Buffer.from('/etc/profile.d/evil.sh').toString('base64')}\nstat=644 0 0 1\n`,
      );
      expect(runInRoot(root, buildAntivirusRestoreScript(ENTRY_ID)).status).toBe(ANTIVIRUS_FILE_EXIT.protected);
    });
  });
});
