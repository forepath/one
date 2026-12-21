import { spawnSync } from 'child_process';

import { UPDATE_MANAGER_HISTORY_SCRIPT, UPDATE_MANAGER_OVERVIEW_SCRIPT } from './update-manager-host.utils';
import {
  assertPackageNames,
  buildAptExactNamesCheck,
  buildProtectedPackagesRegex,
  buildUpdateManagerRebootCommand,
  buildUpdateManagerRunScript,
  UPDATE_MANAGER_TOOLING_READY,
  type UpdateManagerRunSpec,
} from './update-manager-run.utils';

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) return null;

  return result.status === 0 ? null : result.stderr;
}

const PROTECTED = { names: ['openssh-server', 'libc6'], prefixes: ['linux-image-'] };

describe('update-manager-run.utils', () => {
  const specs: UpdateManagerRunSpec[] = [
    { action: 'refresh' },
    { action: 'refresh', manager: 'dnf' },
    { action: 'upgrade', manager: 'apt', scope: 'all' },
    { action: 'upgrade', manager: 'apt', scope: 'security' },
    { action: 'upgrade', manager: 'apt', scope: 'packages', packages: ['curl'] },
    { action: 'upgrade', manager: 'dnf', scope: 'security' },
    { action: 'upgrade', manager: 'snap', scope: 'all' },
    { action: 'upgrade', manager: 'flatpak', scope: 'packages', packages: ['org.mozilla.firefox'] },
    { action: 'upgrade', manager: 'brew', scope: 'all' },
    { action: 'install', manager: 'apt', packages: ['htop', 'jq'] },
    { action: 'install', manager: 'brew', packages: ['python@3.12'] },
    { action: 'remove', manager: 'apt', packages: ['htop'], protectedPackages: PROTECTED },
    { action: 'remove', manager: 'dnf', packages: ['htop'], protectedPackages: PROTECTED },
    { action: 'remove', manager: 'flatpak', packages: ['org.gimp.GIMP'] },
    { action: 'hold', manager: 'apt', packages: ['curl'] },
    { action: 'unhold', manager: 'dnf', packages: ['curl'] },
    { action: 'hold', manager: 'brew', packages: ['jq'] },
    { action: 'automatic-updates', mode: 'all' },
    { action: 'install-tooling', defaultAutomaticMode: 'off' },
    { action: 'uninstall-tooling' },
  ];

  it.each(specs.map((spec) => [`${spec.action} ${spec.manager ?? ''} ${spec.scope ?? ''}`, spec]))(
    'builds a valid script for %s',
    (_label, spec) => {
      expect(bashSyntaxError(buildUpdateManagerRunScript(spec as UpdateManagerRunSpec))).toBeNull();
    },
  );

  describe('pipefail safety (detached runs use set -o pipefail)', () => {
    function runUnderPipefail(script: string): { status: number | null; stdout: string } | null {
      const result = spawnSync('bash', ['-o', 'pipefail', '-c', script], { encoding: 'utf-8' });

      return result.error ? null : { status: result.status, stdout: result.stdout };
    }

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

    it('never pipes into a reader that stops early in any generated script', () => {
      const earlyExit = /\|\s*(grep\s+(-[A-Za-z]*[qm][A-Za-z]*\b)|head\b|sed\s+(-n\s+)?'?\d*q)/;
      const scripts = [
        ...specs.map((spec) => buildUpdateManagerRunScript(spec)),
        buildUpdateManagerRunScript({
          action: 'install',
          manager: 'apt',
          packages: ['sl'],
          protectedPackages: PROTECTED,
        }),
        buildUpdateManagerRunScript({
          action: 'upgrade',
          manager: 'apt',
          scope: 'security',
          protectedPackages: PROTECTED,
        }),
        UPDATE_MANAGER_OVERVIEW_SCRIPT,
        UPDATE_MANAGER_HISTORY_SCRIPT,
        buildUpdateManagerRebootCommand('x'),
      ];

      for (const script of scripts) {
        const offending = script.split('\n').filter((line) => earlyExit.test(line));

        expect(offending).toEqual([]);
      }
    });
  });

  it('holds the package lock for package changes and quotes package names', () => {
    const script = buildUpdateManagerRunScript({ action: 'install', manager: 'apt', packages: ['htop'] });

    expect(script).toContain('flock -w');
    expect(script).toContain("$APT install 'htop'");
    expect(script).toContain('--force-confold');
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

  it('installs the tooling, records new packages and applies the default mode once', () => {
    const script = buildUpdateManagerRunScript({ action: 'install-tooling', defaultAutomaticMode: 'off' });

    expect(script).toContain('cloud-init status --wait');
    expect(script).toContain('installed-packages');
    expect(script).toContain("if [ ! -f /etc/decabill/update-manager/automatic-updates ]; then um_set_auto 'off'; fi");
    expect(script).toContain(UPDATE_MANAGER_TOOLING_READY);
  });

  it('removes only recorded packages and Decabill files on uninstall', () => {
    const script = buildUpdateManagerRunScript({ action: 'uninstall-tooling' });

    expect(script).toContain('/etc/decabill/update-manager/installed-packages');
    expect(script).toContain('rm -rf /etc/decabill/update-manager');
    expect(script).not.toMatch(/remove (apt|dnf)\b/);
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

  it('recovers an interrupted dpkg inside the lock and locks automatic-update changes', () => {
    const upgrade = buildUpdateManagerRunScript({ action: 'upgrade', manager: 'apt', scope: 'all' });

    expect(upgrade.indexOf('flock -w')).toBeLessThan(
      upgrade.indexOf('dpkg --force-confdef --force-confold --configure -a'),
    );
    expect(buildUpdateManagerRunScript({ action: 'upgrade', manager: 'snap', scope: 'all' })).not.toContain(
      '--configure -a',
    );
    expect(buildUpdateManagerRunScript({ action: 'automatic-updates', mode: 'off' })).toContain('flock -w');
  });

  it('refuses package names that are not valid for the manager', () => {
    expect(() => assertPackageNames('apt', ['openssh-server-'])).toThrow();
    expect(() => assertPackageNames('apt', ['-systemd'])).toThrow();
    expect(() => assertPackageNames('apt', ['curl=7.0'])).toThrow();
    expect(() => assertPackageNames('apt', ['curl/noble'])).toThrow();
    expect(() => assertPackageNames('apt', ['lib.*'])).toThrow();
    expect(() => assertPackageNames('dnf', ['bash-'])).toThrow();
    expect(() => assertPackageNames('brew', ['jq-'])).toThrow();
    expect(assertPackageNames('apt', ['libstdc++6', 'python3.12', 'g++'])).toEqual(['libstdc++6', 'python3.12', 'g++']);
    expect(assertPackageNames('apt', [' curl ', 'curl', 'libssl3'])).toEqual(['curl', 'libssl3']);
    expect(() => assertPackageNames('apt', ['curl; rm -rf /'])).toThrow('Invalid package name');
    expect(() => assertPackageNames('apt', ['$(id)'])).toThrow();
    expect(() => assertPackageNames('apt', ['Upper'])).toThrow();
    expect(() => assertPackageNames('dnf', ['../etc'])).toThrow();
    expect(() => assertPackageNames('snap', ['-bad'])).toThrow();
    expect(() => assertPackageNames('flatpak', ['firefox'])).toThrow();
    expect(() => assertPackageNames('brew', ['homebrew/core/jq'])).toThrow();
    expect(assertPackageNames('dnf', ['NetworkManager', 'python3.11'])).toHaveLength(2);
  });

  it('refuses unsupported combinations', () => {
    expect(() => buildUpdateManagerRunScript({ action: 'upgrade', manager: 'snap', scope: 'security' })).toThrow();
    expect(() =>
      buildUpdateManagerRunScript({ action: 'install', manager: 'flatpak', packages: ['org.a.B'] }),
    ).toThrow();
    expect(() => buildUpdateManagerRunScript({ action: 'hold', manager: 'snap', packages: ['lxd'] })).toThrow();
    expect(() => buildUpdateManagerRunScript({ action: 'install', manager: 'apt', packages: [] })).toThrow();
    expect(() => buildUpdateManagerRunScript({ action: 'upgrade', manager: 'apt', scope: 'packages' })).toThrow();
    expect(() => buildUpdateManagerRunScript({ action: 'automatic-updates' })).toThrow();
    expect(() => buildUpdateManagerRunScript({ action: 'upgrade' })).toThrow();
  });

  it('refuses the reboot while a Network Manager change is pending', () => {
    const command = buildUpdateManagerRebootCommand('abc');

    expect(command).toContain('for F in /etc/decabill/network/pending/*.pending');
    expect(command.indexOf('NETWORK_CHANGE_PENDING')).toBeLessThan(command.indexOf('systemd-run'));
  });

  it('schedules the reboot as its own unit', () => {
    expect(buildUpdateManagerRebootCommand('ab-12;x')).toContain('--unit=decabill-update-manager-reboot-ab12x');
    expect(bashSyntaxError(buildUpdateManagerRebootCommand('x'))).toBeNull();
  });
});
