import { spawnSync } from 'child_process';
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

import { ANTIVIRUS_FILE_EXIT } from '../constants/antivirus-file-scripts.constants';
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
  buildAntivirusQuarantineListScript,
  buildAntivirusQuarantineScript,
  buildAntivirusRestoreScript,
} from './antivirus-file-scripts.utils';
import { parseAntivirusFindings, parseAntivirusQuarantine } from './antivirus-parse.utils';
import { buildAntivirusFindingsScript } from './antivirus-scripts.utils';

describe('antivirus-file-scripts.utils', () => {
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

  describe('on a host (bash with stubbed scanner)', () => {
    let root: string;

    beforeEach(() => (root = createScannerHost()));

    afterEach(() => rmSync(root, { recursive: true, force: true }));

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
      const remove = runInRoot(root, buildAntivirusDeleteFileScript({ path: victim, identity: fileIdentity(victim) }));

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
        buildAntivirusDeleteFileScript({ path: join(root, 'linkdir', 'eicar.com'), identity: fileIdentity(file) }),
      );

      expect(viaLink.status).toBe(ANTIVIRUS_FILE_EXIT.unsafe);
      expect(existsSync(file)).toBe(true);

      spawnSync('ln', ['-s', file, join(root, 'link')]);
      expect(
        runInRoot(root, buildAntivirusDeleteFileScript({ path: join(root, 'link'), identity: fileIdentity(file) }))
          .status,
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
        runInRoot(root, buildAntivirusDeleteFileScript({ path: file, identity: fileIdentity(file) })).stdout,
      ).toContain('@@deleted');
      expect(existsSync(file)).toBe(false);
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
          identity: fileIdentity(target),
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
