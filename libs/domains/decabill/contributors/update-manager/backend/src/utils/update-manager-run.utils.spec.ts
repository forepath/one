import {
  UPDATE_MANAGER_HISTORY_SCRIPT,
  UPDATE_MANAGER_OVERVIEW_SCRIPT,
} from '../constants/update-manager-probe-scripts.constants';
import { bashSyntaxError } from '../testing/update-manager-scripts.testing';
import type { UpdateManagerRunSpec } from '../types/update-manager-run.types';

import {
  assertPackageNames,
  buildUpdateManagerRebootCommand,
  buildUpdateManagerRunScript,
} from './update-manager-run.utils';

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

  it('holds the package lock for package changes and quotes package names', () => {
    const script = buildUpdateManagerRunScript({ action: 'install', manager: 'apt', packages: ['htop'] });

    expect(script).toContain('flock -w');
    expect(script).toContain("$APT install 'htop'");
    expect(script).toContain('--force-confold');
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
