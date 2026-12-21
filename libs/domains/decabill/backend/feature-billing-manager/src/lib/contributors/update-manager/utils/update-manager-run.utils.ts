import { shellSingleQuote } from '../../../utils/scripts/env.utils';
import { buildHostPackageLockScript, buildHostPackageManagerScript } from '../../../utils/scripts/host-bootstrap.utils';
import {
  UPDATE_MANAGER_APT_AUTO_FILE,
  UPDATE_MANAGER_APT_ORIGINS_FILE,
  UPDATE_MANAGER_HOST_DIR,
  UPDATE_MANAGER_NETWORK_PENDING_GLOB,
  UPDATE_MANAGER_PACKAGE_NAME_PATTERNS,
  UPDATE_MANAGER_TOOLING_PACKAGES,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
  type UpdateManagerRunAction,
  type UpdateManagerUpgradeScope,
} from '../constants/update-manager.constants';

import { BREW_DETECT_SCRIPT, BREW_RUN_FUNCTION } from './update-manager-host.utils';

/** What each package manager supports (the console hides the rest; the API refuses it). */
export interface UpdateManagerCapabilities {
  upgrade: boolean;
  securityUpgrade: boolean;
  install: boolean;
  remove: boolean;
  hold: boolean;
}

export const UPDATE_MANAGER_CAPABILITIES: Record<UpdateManagerPackageManager, UpdateManagerCapabilities> = {
  apt: { upgrade: true, securityUpgrade: true, install: true, remove: true, hold: true },
  dnf: { upgrade: true, securityUpgrade: true, install: true, remove: true, hold: true },
  snap: { upgrade: true, securityUpgrade: false, install: true, remove: true, hold: false },
  flatpak: { upgrade: true, securityUpgrade: false, install: false, remove: true, hold: false },
  brew: { upgrade: true, securityUpgrade: false, install: true, remove: true, hold: true },
};

export interface UpdateManagerRunSpec {
  action: Exclude<UpdateManagerRunAction, 'reboot'>;
  /** Package manager of package actions; `refresh` without one refreshes every detected manager. */
  manager?: UpdateManagerPackageManager | null;
  /** Validated package names (see {@link assertPackageNames}). */
  packages?: readonly string[];
  scope?: UpdateManagerUpgradeScope;
  mode?: UpdateManagerAutomaticMode;
  /**
   * `install`, `upgrade` and `remove`: names / prefixes that must not be removed, neither named nor as a dependency or
   * conflict (apt dry run checked before the real run).
   */
  protectedPackages?: { names: readonly string[]; prefixes: readonly string[] };
  /** `install-tooling`: automatic-updates mode applied when Decabill never set one on this host. */
  defaultAutomaticMode?: UpdateManagerAutomaticMode;
}

/** Printed by a finished install of the tooling (the run then counts as success). */
export const UPDATE_MANAGER_TOOLING_READY = 'UPDATE_MANAGER_READY';

const LOG_FUNCTION = 'log() { echo "[$(date \'+%Y-%m-%d %H:%M:%S\')] $*"; }';
const APT_ENV = [
  'export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a NEEDRESTART_SUSPEND=1 LC_ALL=C',
  'APT="apt-get -q -y -o DPkg::Lock::Timeout=600 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold"',
].join('\n');
/**
 * Finishes an interrupted dpkg run first (e.g. a task stopped after 12 hours): otherwise every later apt call fails
 * with "dpkg was interrupted". Runs inside the package lock.
 */
const DPKG_RECOVER =
  'if command -v dpkg > /dev/null 2>&1; then dpkg --force-confdef --force-confold --configure -a || log "WARNING: dpkg --configure -a failed"; fi';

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

/** Shell function `um_set_auto <off|security|all>` (needs `HOST_PKG` and `log`). */
export function buildAutomaticUpdatesFunction(): string {
  return `um_set_auto() {
  mkdir -p ${UPDATE_MANAGER_HOST_DIR} && chmod 700 ${UPDATE_MANAGER_HOST_DIR}
  if [ "$HOST_PKG" = apt ]; then
    command -v unattended-upgrade > /dev/null 2>&1 || { log "ERROR: unattended-upgrades is not installed"; return 1; }
    V=1; [ "$1" = off ] && V=0
    printf 'APT::Periodic::Update-Package-Lists "1";\\nAPT::Periodic::Unattended-Upgrade "%s";\\n' "$V" > ${UPDATE_MANAGER_APT_AUTO_FILE}
    if [ "$1" = all ]; then
      printf '%s\\n' '// decabill-mode all' '#clear Unattended-Upgrade::Origins-Pattern;' 'Unattended-Upgrade::Origins-Pattern { "origin=*"; };' > ${UPDATE_MANAGER_APT_ORIGINS_FILE}
    elif [ "$1" = security ]; then
      printf '%s\\n' '// decabill-mode security' '#clear Unattended-Upgrade::Origins-Pattern;' 'Unattended-Upgrade::Origins-Pattern { "origin=\${distro_id},archive=\${distro_codename}-security"; "origin=\${distro_id},codename=\${distro_codename}-security"; };' > ${UPDATE_MANAGER_APT_ORIGINS_FILE}
    else
      rm -f ${UPDATE_MANAGER_APT_ORIGINS_FILE}
    fi
  else
    [ -f /etc/dnf/automatic.conf ] || { log "ERROR: dnf-automatic is not installed"; return 1; }
    T=default; [ "$1" = security ] && T=security
    sed -i -E "s/^upgrade_type *=.*/upgrade_type = $T/; s/^apply_updates *=.*/apply_updates = yes/" /etc/dnf/automatic.conf
    if [ "$1" = off ]; then systemctl disable --now dnf-automatic.timer; else systemctl enable --now dnf-automatic.timer; fi
  fi
  printf '%s\\n' "$1" > ${UPDATE_MANAGER_HOST_DIR}/automatic-updates
  log "Automatic updates: $1"
}`;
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

/** Printed (exit 4) when a Network Manager change waits for confirmation: the reboot is refused. */
export const UPDATE_MANAGER_NETWORK_PENDING_MARKER = 'NETWORK_CHANGE_PENDING';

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

/**
 * Dry-run guard: the packages a simulated apt / dnf transaction would remove (one name per line from `listing`) must
 * not match the protected list; exit 3 otherwise.
 */
function protectedGuard(
  listing: string,
  protectedPackages: { names: readonly string[]; prefixes: readonly string[] },
): string {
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

/**
 * Keeps held packages out of a package list (`--only-upgrade` with a held package aborts the whole run): the list is
 * read from `$1...` and written to `SEL`.
 */
const APT_DROP_HELD = [
  'um_drop_held() {',
  "  local HELD; HELD=\" $(apt-mark showhold 2> /dev/null | tr '\\n' ' ') \"",
  '  SEL=""',
  '  for P in "$@"; do case "$HELD" in *" $P "*) log "Skipping held package $P" ;; *) SEL="$SEL $P" ;; esac; done',
  '}',
].join('\n');

/** Regex (extended, anchored) matching protected names and prefixes, for grep -Ex on the host. */
export function buildProtectedPackagesRegex(protectedPackages: {
  names: readonly string[];
  prefixes: readonly string[];
}): string | null {
  const escape = (value: string) => value.replace(/[.+*?^$()[\]{}|\\]/g, '\\$&');
  const alternatives = [
    ...protectedPackages.names.map((name) => escape(name)),
    ...protectedPackages.prefixes.map((prefix) => `${escape(prefix)}.*`),
  ];

  return alternatives.length > 0 ? `^(${alternatives.join('|')})$` : null;
}

function buildRefresh(manager: UpdateManagerPackageManager | null): string {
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

function buildUpgrade(
  manager: UpdateManagerPackageManager,
  scope: UpdateManagerUpgradeScope,
  quoted: string,
  protectedPackages: { names: readonly string[]; prefixes: readonly string[] },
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

function buildInstall(
  manager: UpdateManagerPackageManager,
  quoted: string,
  protectedPackages: { names: readonly string[]; prefixes: readonly string[] },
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
function buildRemove(
  manager: UpdateManagerPackageManager,
  quoted: string,
  protectedPackages: { names: readonly string[]; prefixes: readonly string[] },
): string {
  const guard = (listing: string) => protectedGuard(listing, protectedPackages);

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

function buildHold(manager: UpdateManagerPackageManager, quoted: string, hold: boolean): string {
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

/**
 * Installs the missing tooling (apt: unattended-upgrades; dnf: dnf-automatic, the versionlock and needs-restarting
 * plugins), records what Decabill installed (only that is removed again) and applies the default automatic-updates mode
 * when Decabill never set one on this host.
 */
function buildToolingInstall(defaultMode: UpdateManagerAutomaticMode | undefined): string {
  const mode = defaultMode ?? 'security';

  return `mkdir -p ${UPDATE_MANAGER_HOST_DIR} && chmod 700 ${UPDATE_MANAGER_HOST_DIR}
NEW=""
if [ "$HOST_PKG" = apt ]; then
  for P in ${UPDATE_MANAGER_TOOLING_PACKAGES.apt.join(' ')}; do case "$(dpkg-query -W -f='\${Status}' "$P" 2> /dev/null)" in *' ok installed') ;; *) NEW="$NEW $P" ;; esac; done
else
  for P in ${UPDATE_MANAGER_TOOLING_PACKAGES.dnf.join(' ')}; do rpm -q "$P" > /dev/null 2>&1 || NEW="$NEW $P"; done
fi
if [ -n "$NEW" ]; then
  log "Installing:$NEW"
  pkg_update
  # shellcheck disable=SC2086
  pkg_install $NEW
  for P in $NEW; do grep -qx "$P" ${UPDATE_MANAGER_HOST_DIR}/installed-packages 2> /dev/null || echo "$P" >> ${UPDATE_MANAGER_HOST_DIR}/installed-packages; done
else
  log "Tooling already present"
fi
if [ ! -f ${UPDATE_MANAGER_HOST_DIR}/automatic-updates ]; then um_set_auto ${shellSingleQuote(mode)}; fi
date -u +%Y-%m-%dT%H:%M:%SZ > ${UPDATE_MANAGER_HOST_DIR}/installed
echo ${UPDATE_MANAGER_TOOLING_READY}`;
}

/**
 * Removes only what Decabill installed and its own files. The package managers and the customer's automatic-updates
 * setting of the distribution stay; Decabill's origin override goes, so unattended-upgrades follows the distribution
 * default again.
 */
function buildToolingUninstall(): string {
  return `if [ -f ${UPDATE_MANAGER_HOST_DIR}/installed-packages ]; then
  PKGS="$(grep -E '^[A-Za-z0-9_][A-Za-z0-9_.+-]*$' ${UPDATE_MANAGER_HOST_DIR}/installed-packages | tr '\\n' ' ')"
  if [ -n "\${PKGS// /}" ]; then
    log "Removing: $PKGS"
    # shellcheck disable=SC2086
    if [ "$HOST_PKG" = apt ]; then $APT remove --no-auto-remove $PKGS; else dnf -y remove --noautoremove $PKGS; fi
  fi
fi
rm -f ${UPDATE_MANAGER_APT_AUTO_FILE} ${UPDATE_MANAGER_APT_ORIGINS_FILE}
rm -rf ${UPDATE_MANAGER_HOST_DIR}
log "Update Manager tooling removed"`;
}
