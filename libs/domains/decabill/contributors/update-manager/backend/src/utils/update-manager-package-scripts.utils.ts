import { shellSingleQuote } from '@forepath/decabill/backend/util-contributor-host';

import { APT_DROP_HELD } from '../constants/update-manager-run-scripts.constants';
import type { UpdateManagerPackageManager, UpdateManagerUpgradeScope } from '../constants/update-manager.constants';
import type { UpdateManagerProtectedPackages } from '../types/update-manager-run.types';

/**
 * Dry-run guard: the packages a simulated apt / dnf transaction would remove (one name per line from `listing`) must
 * not match the protected list; exit 3 otherwise.
 */
export function protectedGuard(listing: string, protectedPackages: UpdateManagerProtectedPackages): string {
  const regex = buildProtectedPackagesRegex(protectedPackages);

  return regex
    ? [
        `BLOCKED="$(${listing} | grep -Ex ${shellSingleQuote(regex)} | sort -u | tr '\\n' ' ' || true)"`,
        'if [ -n "${BLOCKED// /}" ]; then log "ERROR: refusing to remove protected packages: $BLOCKED"; exit 3; fi',
      ].join('\n')
    : '';
}

/**
 * apt names are matched exactly (apt may read `.` / `+` names as regular expressions when no exact name exists).
 * Detached runs use `pipefail`: no reader may stop early (`grep -q` would kill `apt-cache` with SIGPIPE and fail the
 * pipeline although the name exists), so grep reads everything and the installed check uses no pipe at all.
 */
export function buildAptExactNamesCheck(quoted: string, mode: 'available' | 'installed'): string {
  const check =
    mode === 'available'
      ? 'apt-cache pkgnames "$P" 2> /dev/null | grep -Fx -- "$P" > /dev/null'
      : 'case "$(dpkg-query -W -f=\'${Status}\' "$P" 2> /dev/null)" in *\' ok installed\') true ;; *) false ;; esac';

  return `for P in ${quoted}; do ${check} || { log "ERROR: no ${mode} package named $P"; exit 3; }; done`;
}

/** Regex (extended, anchored) matching protected names and prefixes, for grep -Ex on the host. */
export function buildProtectedPackagesRegex(protectedPackages: UpdateManagerProtectedPackages): string | null {
  const escape = (value: string): string => value.replace(/[.+*?^$()[\]{}|\\]/g, '\\$&');
  const alternatives = [
    ...protectedPackages.names.map((name) => escape(name)),
    ...protectedPackages.prefixes.map((prefix) => `${escape(prefix)}.*`),
  ];

  return alternatives.length > 0 ? `^(${alternatives.join('|')})$` : null;
}

export function buildRefresh(manager: UpdateManagerPackageManager | null): string {
  const parts: Record<UpdateManagerPackageManager, string> = {
    apt: 'if command -v apt-get > /dev/null 2>&1; then log "Refreshing apt package lists"; $APT update; fi',
    dnf: 'if command -v dnf > /dev/null 2>&1; then log "Refreshing dnf metadata"; dnf -y makecache --refresh; fi',
    snap: 'if command -v snap > /dev/null 2>&1; then log "Checking snaps"; snap refresh --list || true; fi',
    flatpak:
      'if command -v flatpak > /dev/null 2>&1; then log "Refreshing flatpak metadata"; flatpak update --appstream -y --noninteractive --system || true; fi',
    brew: 'if [ -n "$BREW_BIN" ]; then log "Updating Homebrew"; brew_run update; fi',
  };

  return manager ? parts[manager] : Object.values(parts).join('\n');
}

export function buildUpgrade(
  manager: UpdateManagerPackageManager,
  scope: UpdateManagerUpgradeScope,
  quoted: string,
  protectedPackages: UpdateManagerProtectedPackages,
): string {
  if (scope === 'packages' && !quoted) throw new Error('Upgrading selected packages needs packages');

  if (scope === 'security' && !['apt', 'dnf'].includes(manager)) {
    throw new Error(`${manager} has no security updates`);
  }

  switch (manager) {
    case 'apt':
      // `upgrade --with-new-pkgs` never removes packages and skips held ones.
      if (scope === 'all') return '$APT update\n$APT upgrade --with-new-pkgs';

      return [
        '$APT update',
        APT_DROP_HELD,
        scope === 'security'
          ? "PKGS=\"$(apt list --upgradable 2> /dev/null | awk -F/ '$2 ~ /^[^ ]*-security/ {print $1}' | tr '\\n' ' ')\""
          : `${buildAptExactNamesCheck(quoted, 'installed')}\nPKGS=${shellSingleQuote(quoted.replace(/'/g, ''))}`,
        '# shellcheck disable=SC2086',
        'um_drop_held $PKGS',
        'if [ -z "${SEL// /}" ]; then log "Nothing to upgrade"; exit 0; fi',
        'log "Upgrading:$SEL"',
        '# shellcheck disable=SC2086',
        protectedGuard(
          "apt-get -s install --only-upgrade $SEL 2> /dev/null | awk '/^Remv /{print $2}'",
          protectedPackages,
        ),
        '# shellcheck disable=SC2086',
        '$APT install --only-upgrade $SEL',
      ]
        .filter(Boolean)
        .join('\n');
    case 'dnf':
      if (scope === 'all') return 'dnf -y upgrade --refresh';

      if (scope === 'security') return 'dnf -y upgrade --security --refresh';

      return `dnf -y upgrade ${quoted}`;
    case 'snap':
      return scope === 'all' ? 'snap refresh' : `snap refresh ${quoted}`;
    case 'flatpak':
      return scope === 'all'
        ? 'flatpak update -y --noninteractive --system'
        : `flatpak update -y --noninteractive --system ${quoted}`;
    case 'brew':
      return scope === 'all' ? 'brew_run update\nbrew_run upgrade' : `brew_run update\nbrew_run upgrade ${quoted}`;
  }
}

export function buildInstall(
  manager: UpdateManagerPackageManager,
  quoted: string,
  protectedPackages: UpdateManagerProtectedPackages,
): string {
  switch (manager) {
    case 'apt':
      // Conflicts of a new package make apt remove others (e.g. sysvinit-core removes systemd-sysv): dry run first.
      return [
        '$APT update',
        buildAptExactNamesCheck(quoted, 'available'),
        protectedGuard(`apt-get -s install ${quoted} 2> /dev/null | awk '/^Remv /{print $2}'`, protectedPackages),
        `$APT install ${quoted}`,
      ]
        .filter(Boolean)
        .join('\n');
    case 'dnf':
      // Without --allowerasing dnf refuses transactions that would remove installed packages.
      return `dnf -y --setopt=allowerasing=False install ${quoted}`;
    case 'snap':
      return `snap install ${quoted}`;
    case 'brew':
      return `brew_run install ${quoted}`;
    case 'flatpak':
      throw new Error('Flatpak applications cannot be installed here');
  }
}

/**
 * Removes packages after a dry run: apt and dnf also remove packages that depend on the named ones, so the dry run's
 * removals are checked against the protected list first.
 */
export function buildRemove(
  manager: UpdateManagerPackageManager,
  quoted: string,
  protectedPackages: UpdateManagerProtectedPackages,
): string {
  const guard = (listing: string): string => protectedGuard(listing, protectedPackages);

  switch (manager) {
    case 'apt':
      return [
        buildAptExactNamesCheck(quoted, 'installed'),
        guard(`apt-get -s remove ${quoted} 2> /dev/null | awk '/^Remv /{print $2}'`),
        `$APT remove --no-auto-remove ${quoted}`,
      ]
        .filter(Boolean)
        .join('\n');
    case 'dnf':
      return [
        // Every word of the transaction table (and of dnf's own "protected packages" refusal) is checked.
        guard(`dnf -q --assumeno remove ${quoted} 2>&1 | tr -s ' \\t,:' '\\n'`),
        `dnf -y remove --noautoremove ${quoted}`,
      ]
        .filter(Boolean)
        .join('\n');
    case 'snap':
      return `snap remove ${quoted}`;
    case 'flatpak':
      return `flatpak uninstall -y --noninteractive --system ${quoted}`;
    case 'brew':
      return `brew_run uninstall ${quoted}`;
  }
}

export function buildHold(manager: UpdateManagerPackageManager, quoted: string, hold: boolean): string {
  switch (manager) {
    case 'apt':
      return `apt-mark ${hold ? 'hold' : 'unhold'} ${quoted}`;
    case 'dnf':
      return `dnf -y versionlock ${hold ? 'add' : 'delete'} ${quoted}`;
    case 'brew':
      return `brew_run ${hold ? 'pin' : 'unpin'} ${quoted}`;
    default:
      throw new Error(`${manager} packages cannot be held`);
  }
}
