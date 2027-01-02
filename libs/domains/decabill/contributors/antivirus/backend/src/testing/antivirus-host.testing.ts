import { spawnSync, type SpawnSyncReturns } from 'child_process';
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { ANTIVIRUS_SCAN_RUNNER_SCRIPT } from '../constants/antivirus-setup-scripts.constants';

export const SCAN_ID = '3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f';
export const ENTRY_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

export function bashAvailable(): boolean {
  return !spawnSync('bash', ['-c', 'true']).error;
}

export function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

/** Moves the Decabill host paths of a script into a temporary root. */
export function relocate(root: string, script: string): string {
  return script
    .replaceAll('/var/lib/decabill', join(root, 'state'))
    .replaceAll('/etc/decabill', join(root, 'etc'))
    .replaceAll('/usr/local/lib/decabill', join(root, 'lib'));
}

export function runInRoot(
  root: string,
  script: string,
  env: Record<string, string> = {},
  bashOptions: string[] = [],
): SpawnSyncReturns<string> {
  return spawnSync('bash', [...bashOptions, '-c', relocate(root, script)], {
    encoding: 'utf-8',
    env: { PATH: `${join(root, 'bin')}:/usr/local/bin:/usr/bin:/bin`, ...env },
  });
}

/** `device:inode` of a file, as the host scripts compute it. */
export function fileIdentity(path: string): string {
  return spawnSync('stat', ['-c', '%d:%i', path], { encoding: 'utf-8' }).stdout.trim();
}

/** A temporary folder that looks like a server with the scanner installed. The caller removes it. */
export function createScannerHost(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'decabill-av-')));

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

  return root;
}
