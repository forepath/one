import { spawnSync } from 'child_process';

import { buildAptExactNamesCheck, buildProtectedPackagesRegex } from './update-manager-package-scripts.utils';
import { buildUpdateManagerRunScript } from './update-manager-run.utils';

const PROTECTED = { names: ['openssh-server', 'libc6'], prefixes: ['linux-image-'] };

/** Detached runs use `set -o pipefail`. */
function runUnderPipefail(script: string): { status: number | null; stdout: string } | null {
  const result = spawnSync('bash', ['-o', 'pipefail', '-c', script], { encoding: 'utf-8' });

  return result.error ? null : { status: result.status, stdout: result.stdout };
}

describe('scripts that change packages', () => {
  it('finds an existing apt package although apt-cache prints far more than a pipe buffer', () => {
    // The match comes first, then 300k lines: an early-exiting grep would SIGPIPE apt-cache and fail the pipeline.
    const stub = 'apt-cache() { echo sl; seq 1 300000; }; log() { echo "$*"; }';
    const found = runUnderPipefail(`${stub}\n${buildAptExactNamesCheck("'sl'", 'available')}\necho FOUND`);
    const missing = runUnderPipefail(`${stub}\n${buildAptExactNamesCheck("'nope'", 'available')}\necho FOUND`);

    if (!found || !missing) return;

    expect(found).toEqual({ status: 0, stdout: 'FOUND\n' });
    expect(missing.status).toBe(3);
    expect(missing.stdout).toContain('no available package named nope');
  });

  it('treats held packages as installed and removed ones as missing', () => {
    const stub = [
      'log() { echo "$*"; }',
      'dpkg-query() { case "$3" in curl) echo -n "hold ok installed" ;; old) echo -n "deinstall ok config-files" ;; *) echo -n "install ok installed" ;; esac; }',
    ].join('\n');
    const held = runUnderPipefail(`${stub}\n${buildAptExactNamesCheck("'curl' 'jq'", 'installed')}\necho OK`);
    const removed = runUnderPipefail(`${stub}\n${buildAptExactNamesCheck("'old'", 'installed')}\necho OK`);

    if (!held || !removed) return;

    expect(held).toEqual({ status: 0, stdout: 'OK\n' });
    expect(removed.status).toBe(3);
  });

  it('checks the dry run of a removal against the protected packages', () => {
    const apt = buildUpdateManagerRunScript({
      action: 'remove',
      manager: 'apt',
      packages: ['x11-common'],
      protectedPackages: PROTECTED,
    });

    expect(apt).toContain("apt-get -s remove 'x11-common'");
    expect(apt).toContain("grep -Ex '^(openssh-server|libc6|linux-image-.*)$'");
    expect(apt.indexOf('BLOCKED=')).toBeLessThan(apt.indexOf('$APT remove'));
    expect(buildProtectedPackagesRegex({ names: ['a.b+c'], prefixes: [] })).toBe('^(a\\.b\\+c)$');
    expect(buildProtectedPackagesRegex({ names: [], prefixes: [] })).toBeNull();
  });

  it('dry-runs apt installs and upgrades of named packages against the protected list and checks exact names', () => {
    const install = buildUpdateManagerRunScript({
      action: 'install',
      manager: 'apt',
      packages: ['sysvinit-core'],
      protectedPackages: PROTECTED,
    });

    expect(install).toContain('apt-cache pkgnames "$P" 2> /dev/null | grep -Fx -- "$P" > /dev/null');
    expect(install).toContain("apt-get -s install 'sysvinit-core' 2> /dev/null | awk '/^Remv /{print $2}'");
    expect(install.indexOf('BLOCKED=')).toBeLessThan(install.indexOf("$APT install 'sysvinit-core'"));

    const selected = buildUpdateManagerRunScript({
      action: 'upgrade',
      manager: 'apt',
      scope: 'packages',
      packages: ['curl', 'openssl'],
      protectedPackages: PROTECTED,
    });

    expect(selected).toContain("PKGS='curl openssl'");
    expect(selected).toContain('um_drop_held $PKGS');
    expect(selected).toContain('apt-get -s install --only-upgrade $SEL');
    expect(selected).toContain('$APT install --only-upgrade $SEL');
    expect(selected).not.toContain('--allow-change-held-packages');
    expect(buildUpdateManagerRunScript({ action: 'install', manager: 'dnf', packages: ['htop'] })).toContain(
      '--setopt=allowerasing=False',
    );
  });
});
