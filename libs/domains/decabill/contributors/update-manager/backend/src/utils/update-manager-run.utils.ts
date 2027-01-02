import {
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
  shellSingleQuote,
} from '@forepath/decabill/backend/util-contributor-host';

import { UPDATE_MANAGER_NETWORK_PENDING_GLOB } from '../constants/update-manager-host.constants';
import { UPDATE_MANAGER_PACKAGE_NAME_PATTERNS } from '../constants/update-manager-packages.constants';
import { BREW_DETECT_SCRIPT, BREW_RUN_FUNCTION } from '../constants/update-manager-probe-scripts.constants';
import {
  APT_ENV,
  DPKG_RECOVER,
  LOG_FUNCTION,
  UPDATE_MANAGER_NETWORK_PENDING_MARKER,
} from '../constants/update-manager-run-scripts.constants';
import type { UpdateManagerPackageManager } from '../constants/update-manager.constants';
import type { UpdateManagerRunSpec } from '../types/update-manager-run.types';

import {
  buildHold,
  buildInstall,
  buildRefresh,
  buildRemove,
  buildUpgrade,
} from './update-manager-package-scripts.utils';
import {
  buildAutomaticUpdatesFunction,
  buildToolingInstall,
  buildToolingUninstall,
} from './update-manager-tooling-scripts.utils';

/** Throws when a name does not fit the manager's package name format (names end up in shell commands). */
export function assertPackageNames(manager: UpdateManagerPackageManager, packages: readonly string[]): string[] {
  const pattern = UPDATE_MANAGER_PACKAGE_NAME_PATTERNS[manager];
  const names: string[] = [];

  for (const raw of packages) {
    const name = raw.trim();

    if (name === '') {
      continue;
    }

    // Only names that passed the pattern are collected (like the Container Manager id checks).
    if (pattern.test(name) && !name.includes('..')) {
      if (!names.includes(name)) {
        names.push(name);
      }

      continue;
    }

    throw new Error(`Invalid package name: ${name.slice(0, 64)}`);
  }

  return names;
}

/**
 * Body of a detached run (bash without shebang; started by the detached-run helper). Package changes hold the host
 * package lock shared by the add-ons. Package names must be validated before ({@link assertPackageNames}); they are
 * single-quoted again here.
 */
export function buildUpdateManagerRunScript(spec: UpdateManagerRunSpec): string {
  const manager = spec.manager ?? null;
  const packages = manager ? assertPackageNames(manager, spec.packages ?? []) : [];
  const quoted = packages.map((name) => shellSingleQuote(name)).join(' ');
  const lines = ['set -e', LOG_FUNCTION];

  if (spec.action === 'install-tooling' || spec.action === 'uninstall-tooling') {
    lines.push(
      'if command -v cloud-init > /dev/null 2>&1; then cloud-init status --wait > /dev/null 2>&1 || true; fi',
      buildHostPackageLockScript(),
      buildHostPackageManagerScript(),
      APT_ENV,
      DPKG_RECOVER,
      buildAutomaticUpdatesFunction(),
      spec.action === 'install-tooling' ? buildToolingInstall(spec.defaultAutomaticMode) : buildToolingUninstall(),
    );

    return lines.join('\n');
  }

  if (spec.action === 'automatic-updates') {
    if (!spec.mode) throw new Error('Automatic updates need a mode');

    lines.push(
      buildHostPackageLockScript(),
      buildHostPackageManagerScript(),
      buildAutomaticUpdatesFunction(),
      `um_set_auto ${shellSingleQuote(spec.mode)}`,
    );

    return lines.join('\n');
  }

  lines.push(buildHostPackageLockScript(), APT_ENV);

  if (manager === 'apt' || (spec.action === 'refresh' && !manager)) {
    lines.push(DPKG_RECOVER);
  }

  if (manager === 'brew' || (spec.action === 'refresh' && !manager)) {
    lines.push(
      BREW_DETECT_SCRIPT,
      BREW_RUN_FUNCTION,
      manager === 'brew' ? '[ -n "$BREW_BIN" ] || { log "ERROR: Homebrew is not installed"; exit 1; }' : '',
    );
  }

  if (spec.action === 'refresh') {
    lines.push(buildRefresh(manager));

    return lines.filter((line) => line !== '').join('\n');
  }

  if (!manager) throw new Error(`${spec.action} needs a package manager`);

  if (spec.action !== 'upgrade' && packages.length === 0) throw new Error(`${spec.action} needs packages`);

  const protectedPackages = spec.protectedPackages ?? { names: [], prefixes: [] };

  switch (spec.action) {
    case 'upgrade':
      lines.push(buildUpgrade(manager, spec.scope ?? 'all', quoted, protectedPackages));
      break;
    case 'install':
      lines.push(buildInstall(manager, quoted, protectedPackages));
      break;
    case 'remove':
      lines.push(buildRemove(manager, quoted, protectedPackages));
      break;
    case 'hold':
    case 'unhold':
      lines.push(buildHold(manager, quoted, spec.action === 'hold'));
      break;
  }

  return lines.filter((line) => line !== '').join('\n');
}

/**
 * Reboots in 15 seconds (the command returns first; the unit outlives the session). Refused while a Network Manager
 * change is pending on the host: the reboot would drop the change or its automatic rollback.
 */
export function buildUpdateManagerRebootCommand(unitSuffix: string): string {
  const suffix = unitSuffix.replace(/[^a-z0-9]/gi, '').slice(0, 32) || 'now';

  return [
    `for F in ${UPDATE_MANAGER_NETWORK_PENDING_GLOB}; do [ -e "$F" ] && { echo ${UPDATE_MANAGER_NETWORK_PENDING_MARKER}; exit 4; }; done`,
    `systemd-run --quiet --collect --on-active=15 --unit=decabill-update-manager-reboot-${suffix} /bin/systemctl reboot && echo REBOOT_SCHEDULED`,
  ].join('\n');
}
