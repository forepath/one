import {
  UPDATE_MANAGER_APT_ORIGINS_FILE,
  UPDATE_MANAGER_AUTOMATIC_MODES,
  UPDATE_MANAGER_BREW_OWNER_PATTERN,
  UPDATE_MANAGER_HOST_DIR,
  UPDATE_MANAGER_MAX_HELD_PER_MANAGER,
  UPDATE_MANAGER_MAX_HISTORY_ENTRIES,
  UPDATE_MANAGER_MAX_UPDATES_PER_MANAGER,
  UPDATE_MANAGER_PACKAGE_MANAGERS,
  UPDATE_MANAGER_UNSUPPORTED_MANAGERS,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
  type UpdateManagerUnsupportedManager,
} from '../constants/update-manager.constants';

/**
 * Read-only host probe of the Update Manager (pure builders and parsers; exported for tests). One script prints every
 * section behind an `@@<name>` marker line; the package lists are read from the local caches (`apt list`, `dnf -C`),
 * so the probe is fast and never changes the host. Snap, Flatpak and Homebrew ask their stores with a time limit.
 */

/**
 * Homebrew prefixes: the shared one (`/home/linuxbrew/.linuxbrew`, any non-root owner) and per-user ones
 * (`/home/<user>/.linuxbrew`, owned by that user, as are its `bin/brew`). First match wins.
 */
export const BREW_DETECT_SCRIPT = [
  'BREW_BIN=; BREW_OWNER=',
  'for B in /home/linuxbrew/.linuxbrew/bin/brew /home/*/.linuxbrew/bin/brew; do',
  '  [ -x "$B" ] && [ ! -L "$B" ] || continue',
  '  P="$(dirname "$(dirname "$B")")"',
  '  O="$(stat -c %U "$P" 2> /dev/null || true)"',
  '  case "$O" in ""|root|*[!a-z0-9_-]*) continue ;; esac',
  '  [ "$(stat -c %U "$B" 2> /dev/null)" = "$O" ] || continue',
  '  [ "$P" = /home/linuxbrew/.linuxbrew ] || [ "$P" = "/home/$O/.linuxbrew" ] || continue',
  '  BREW_BIN="$B"; BREW_OWNER="$O"; break',
  'done',
].join('\n');

/**
 * Runs brew as the prefix owner (Homebrew refuses root) with a clean environment, without auto-updating taps, and
 * without any of root's descriptors: the package lock (fd 9) is closed, stdin is /dev/null and output goes through a
 * pipe (the user process never holds the root-owned run log).
 */
export const BREW_RUN_FUNCTION = [
  'brew_run() {',
  '  local H; H="$(getent passwd "$BREW_OWNER" | cut -d: -f6)"',
  '  runuser -u "$BREW_OWNER" -- env -i HOME="$H" USER="$BREW_OWNER" LOGNAME="$BREW_OWNER" LANG=C.UTF-8 PATH="$(dirname "$BREW_BIN"):/usr/local/bin:/usr/bin:/bin" HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 HOMEBREW_NO_ANALYTICS=1 "$BREW_BIN" "$@" 9>&- < /dev/null 2>&1 | cat',
  '}',
].join('\n');

/** Network-bound listings (snap store, flatpak remotes, brew) stop after this many seconds. */
const STORE_TIMEOUT_SECONDS = 45;

export const UPDATE_MANAGER_OVERVIEW_SCRIPT = [
  'export LC_ALL=C',
  BREW_DETECT_SCRIPT,
  BREW_RUN_FUNCTION,
  'echo @@os',
  '(. /etc/os-release 2> /dev/null && printf \'%s\\t%s\\t%s\\n\' "${ID:-}" "${VERSION_ID:-}" "${PRETTY_NAME:-}") || true',
  'echo @@tooling',
  `if [ -f ${UPDATE_MANAGER_HOST_DIR}/installed ]; then echo installed; else echo missing; fi`,
  'echo @@managers',
  'command -v apt-get > /dev/null 2>&1 && echo apt',
  'command -v dnf > /dev/null 2>&1 && echo dnf',
  'command -v snap > /dev/null 2>&1 && echo snap',
  'command -v flatpak > /dev/null 2>&1 && echo flatpak',
  '[ -n "$BREW_BIN" ] && printf \'brew\\t%s\\n\' "$BREW_OWNER"',
  ...UPDATE_MANAGER_UNSUPPORTED_MANAGERS.map((name) => `command -v ${name} > /dev/null 2>&1 && echo ${name}`),
  'if command -v apt-get > /dev/null 2>&1; then',
  '  echo @@apt-upgradable; apt list --upgradable 2> /dev/null || true',
  '  echo @@apt-held; apt-mark showhold 2> /dev/null || true',
  'fi',
  'if command -v dnf > /dev/null 2>&1; then',
  // repoquery prints one line per package (check-update wraps long names when stdout is not a terminal).
  '  echo @@dnf-updates; dnf -q -C repoquery --upgrades --latest-limit 1 --qf \'%{name}.%{arch} %{evr} %{repoid}\' 2> /dev/null; echo "@@dnf-exit $?"',
  '  echo @@dnf-security; dnf -q -C updateinfo list --security --updates 2> /dev/null || true',
  '  echo @@dnf-held; dnf -q -C versionlock list 2> /dev/null || true',
  'fi',
  'if command -v snap > /dev/null 2>&1; then',
  `  echo @@snap-updates; timeout ${STORE_TIMEOUT_SECONDS} snap refresh --list 2> /dev/null || true`,
  `  echo @@snap-installed; snap list 2> /dev/null | tail -n +2 | awk '{print $1}' || true`,
  'fi',
  'if command -v flatpak > /dev/null 2>&1; then',
  `  echo @@flatpak-updates; timeout ${STORE_TIMEOUT_SECONDS} flatpak remote-ls --system --updates --columns=application,version,branch,origin 2> /dev/null || true`,
  'fi',
  'if [ -n "$BREW_BIN" ]; then',
  `  echo @@brew-outdated; timeout ${STORE_TIMEOUT_SECONDS} brew_run outdated --json=v2 2> /dev/null || true`,
  'fi',
  'echo @@reboot',
  'R=no',
  '[ -f /var/run/reboot-required ] && R=yes',
  'if command -v dnf > /dev/null 2>&1 && dnf -q needs-restarting --help > /dev/null 2>&1; then dnf -q needs-restarting -r > /dev/null 2>&1; [ $? -eq 1 ] && R=yes; fi',
  'K="$(ls -1 /boot/vmlinuz-* 2> /dev/null | sed \'s#^/boot/vmlinuz-##\' | grep -v rescue | sort -V | tail -n 1)"',
  '[ -n "$K" ] && [ "$K" != "$(uname -r)" ] && R=yes',
  'echo "$R"',
  "[ -f /var/run/reboot-required.pkgs ] && sort -u /var/run/reboot-required.pkgs | awk 'NR <= 50'",
  'echo @@auto',
  'if command -v apt-get > /dev/null 2>&1; then',
  '  if command -v unattended-upgrade > /dev/null 2>&1; then',
  '    V="$(apt-config dump APT::Periodic::Unattended-Upgrade 2> /dev/null | sed -n \'s/.*"\\(.*\\)".*/\\1/p\' | tail -n 1)"',
  `    if [ "$V" != "1" ]; then echo off; elif grep -q 'decabill-mode all' ${UPDATE_MANAGER_APT_ORIGINS_FILE} 2> /dev/null; then echo all; else echo security; fi`,
  '  else echo unavailable; fi',
  'elif command -v dnf > /dev/null 2>&1; then',
  '  if [ -f /etc/dnf/automatic.conf ]; then',
  '    if systemctl is-enabled dnf-automatic.timer > /dev/null 2>&1; then',
  '      T="$(sed -n \'s/^upgrade_type *= *//p\' /etc/dnf/automatic.conf | tail -n 1)"',
  '      if [ "$T" = security ]; then echo security; else echo all; fi',
  '    else echo off; fi',
  '  else echo unavailable; fi',
  'else echo unavailable; fi',
  'echo @@end',
].join('\n');

/** Host package transactions (apt history log or dnf history), newest first. */
export const UPDATE_MANAGER_HISTORY_SCRIPT = [
  'export LC_ALL=C',
  'if [ -f /var/log/apt/history.log ]; then',
  '  echo @@apt-history',
  `  tail -n 4000 /var/log/apt/history.log`,
  'elif command -v dnf > /dev/null 2>&1; then',
  '  echo @@dnf-history',
  `  dnf -q history list 2> /dev/null | awk 'NR <= ${UPDATE_MANAGER_MAX_HISTORY_ENTRIES + 2}'`,
  'fi',
  'echo @@end',
].join('\n');

export interface UpdateManagerPendingUpdate {
  name: string;
  currentVersion: string | null;
  newVersion: string | null;
  /** Repository, channel or remote the update comes from. */
  source: string | null;
  security: boolean;
  held: boolean;
}

export interface UpdateManagerManagerProbe {
  manager: UpdateManagerPackageManager;
  updates: UpdateManagerPendingUpdate[];
  held: string[];
  /** Installed snaps (protection of the base snaps); empty for the other managers. */
  installed?: string[];
  /** Brew only: the Linux user owning the prefix. */
  owner?: string | null;
  /** The listing failed (e.g. no metadata cache yet): the console suggests a refresh. */
  listingFailed: boolean;
  truncated: boolean;
}

export interface UpdateManagerHostProbe {
  os: { id: string | null; versionId: string | null; prettyName: string | null };
  toolingInstalled: boolean;
  managers: UpdateManagerManagerProbe[];
  unsupportedManagers: UpdateManagerUnsupportedManager[];
  reboot: { required: boolean; packages: string[] };
  automaticUpdates: UpdateManagerAutomaticMode | null;
}

export interface UpdateManagerHistoryEntry {
  id: string;
  startedAt: string | null;
  command: string | null;
  /** Counted packages per change kind. */
  installed: number;
  upgraded: number;
  removed: number;
  /** dnf: action summary as printed (e.g. "Install", "Upgrade"). */
  actions: string | null;
}

/** Splits `@@name` sections (repeated names concatenate; text before the first marker is dropped). */
export function splitSections(stdout: string | undefined): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current: string[] | null = null;

  for (const raw of (stdout ?? '').replace(/\r/g, '').split('\n')) {
    const marker = /^@@([a-z-]+)(?: (.*))?$/.exec(raw);

    if (marker) {
      const name = marker[2] !== undefined ? `${marker[1]}:${marker[2]}` : marker[1];

      current = sections.get(name) ?? [];
      sections.set(name, current);
      continue;
    }

    current?.push(raw);
  }

  return sections;
}

export function parseUpdateManagerProbe(stdout: string | undefined): UpdateManagerHostProbe {
  const sections = splitSections(stdout);
  const lines = (name: string) => (sections.get(name) ?? []).filter((line) => line.trim() !== '');
  const [osLine] = lines('os');
  const [osId, osVersion, osName] = (osLine ?? '').split('\t');
  const detected = lines('managers').map((line) => line.split('\t'));
  const managerNames = new Set(detected.map(([name]) => name));
  const brewOwner = detected.find(([name]) => name === 'brew')?.[1] ?? null;
  const managers: UpdateManagerManagerProbe[] = [];

  for (const manager of UPDATE_MANAGER_PACKAGE_MANAGERS) {
    if (!managerNames.has(manager)) continue;

    if (manager === 'apt') {
      const held = capList(lines('apt-held').filter(isPlainToken), UPDATE_MANAGER_MAX_HELD_PER_MANAGER);
      const updates = parseAptUpgradable(lines('apt-upgradable'), new Set(held.items));

      managers.push(probe('apt', updates, held.items, held.truncated));
    } else if (manager === 'dnf') {
      const exit = [...sections.keys()].find((key) => key.startsWith('dnf-exit:'))?.slice('dnf-exit:'.length);
      const held = capList(parseDnfVersionlock(lines('dnf-held')), UPDATE_MANAGER_MAX_HELD_PER_MANAGER);
      const security = parseDnfSecurity(lines('dnf-security'));
      const updates = parseDnfCheckUpdate(lines('dnf-updates'), security, new Set(held.items));

      // check-update: 0 = none, 100 = updates, anything else = error (e.g. no cache yet).
      managers.push({
        ...probe('dnf', updates, held.items, held.truncated),
        listingFailed: exit !== '0' && exit !== '100',
      });
    } else if (manager === 'snap') {
      const installed = lines('snap-installed').filter(isPlainToken);

      managers.push({ ...probe('snap', parseSnapRefreshList(lines('snap-updates')), [], false), installed });
    } else if (manager === 'flatpak') {
      managers.push(probe('flatpak', parseFlatpakUpdates(lines('flatpak-updates')), [], false));
    } else if (manager === 'brew') {
      const owner = brewOwner && UPDATE_MANAGER_BREW_OWNER_PATTERN.test(brewOwner) ? brewOwner : null;
      const brew = parseBrewOutdated((sections.get('brew-outdated') ?? []).join('\n'));

      managers.push({ ...probe('brew', brew.updates, brew.held, false), owner, listingFailed: brew.failed });
    }
  }

  const reboot = lines('reboot');
  const automatic = lines('auto')[0]?.trim() ?? '';

  return {
    os: { id: emptyToNull(osId), versionId: emptyToNull(osVersion), prettyName: emptyToNull(osName) },
    toolingInstalled: lines('tooling')[0]?.trim() === 'installed',
    managers,
    unsupportedManagers: UPDATE_MANAGER_UNSUPPORTED_MANAGERS.filter((name) => managerNames.has(name)),
    reboot: {
      required: reboot[0]?.trim() === 'yes',
      packages: reboot
        .slice(1)
        .map((line) => line.trim())
        .filter(isPlainToken)
        .slice(0, 50),
    },
    automaticUpdates: (UPDATE_MANAGER_AUTOMATIC_MODES as readonly string[]).includes(automatic)
      ? (automatic as UpdateManagerAutomaticMode)
      : null,
  };
}

/**
 * `apt list --upgradable` rows: `openssl/noble-updates,noble-security 3.0.13-0ubuntu3.4 amd64 [upgradable from: 3.0.13-0ubuntu3.1]`.
 * Security: one of the suites is a `-security` suite.
 */
export function parseAptUpgradable(lines: readonly string[], held: ReadonlySet<string>): UpdateManagerPendingUpdate[] {
  const updates: UpdateManagerPendingUpdate[] = [];

  for (const line of lines) {
    const match = /^([a-z0-9][a-z0-9+.-]*)\/(\S+)\s+(\S+)\s+\S+(?:\s+\[upgradable from: ([^\]]+)\])?/.exec(line.trim());

    if (!match) continue;

    const suites = match[2].split(',');

    updates.push({
      name: match[1],
      newVersion: match[3],
      currentVersion: match[4]?.trim() || null,
      source: match[2],
      security: suites.some((suite) => /-security$/.test(suite)),
      held: held.has(match[1]),
    });
  }

  return updates;
}

/** NEVRA (`openssl-libs-1:3.0.7-27.el9.x86_64`) or name-version-release → package name. */
export function rpmNameFromNevra(nevra: string): string | null {
  const withoutArch = nevra.replace(/\.(x86_64|aarch64|noarch|i686|s390x|ppc64le|src|\*)$/, '');
  const parts = withoutArch.split('-');

  if (parts.length < 3) return null;

  const name = parts.slice(0, -2).join('-');

  return /^[A-Za-z0-9_][A-Za-z0-9_.+-]*$/.test(name) ? name : null;
}

/** `dnf updateinfo list --security --updates` rows: `RLSA-2024:1234 Important/Sec. openssl-libs-1:3.0.7-27.el9.x86_64`. */
export function parseDnfSecurity(lines: readonly string[]): Set<string> {
  const names = new Set<string>();

  for (const line of lines) {
    const columns = line.trim().split(/\s+/);

    if (columns.length < 3 || !/\/Sec\.?$|^Sec/i.test(columns[1] ?? '')) continue;

    const name = rpmNameFromNevra(columns[columns.length - 1]);

    if (name) names.add(name);
  }

  return names;
}

/**
 * Pending dnf updates: `dnf repoquery --upgrades --qf '%{name}.%{arch} %{evr} %{repoid}'` rows (one line each), also the
 * `dnf check-update` table (`openssl-libs.x86_64   1:3.0.7-27.el9   baseos`), whose long names wrap onto a continuation
 * line when stdout is not a terminal; both are joined again. Stops at "Obsoleting Packages".
 */
export function parseDnfCheckUpdate(
  lines: readonly string[],
  security: ReadonlySet<string>,
  held: ReadonlySet<string>,
): UpdateManagerPendingUpdate[] {
  const updates: UpdateManagerPendingUpdate[] = [];
  const seen = new Set<string>();

  for (const line of joinWrappedDnfRows(lines)) {
    if (/^Obsoleting Packages/i.test(line.trim())) break;

    const match = /^([A-Za-z0-9_][A-Za-z0-9_.+-]*)\.([a-z0-9_]+)\s+(\S+)\s+(\S+)\s*$/.exec(line.trim());

    if (!match || seen.has(match[1])) continue;

    seen.add(match[1]);
    updates.push({
      name: match[1],
      newVersion: match[3],
      currentVersion: null,
      source: match[4],
      security: security.has(match[1]),
      held: held.has(match[1]),
    });
  }

  return updates;
}

/** A lone `name.arch` followed by an indented `version repo` line is one wrapped table row. */
function joinWrappedDnfRows(lines: readonly string[]): string[] {
  const joined: string[] = [];

  for (let index = 0; index < lines.length; index++) {
    const current = lines[index];
    const next = lines[index + 1];

    if (
      /^\S+$/.test(current.trim()) &&
      next !== undefined &&
      /^\s/.test(next) &&
      next.trim().split(/\s+/).length === 2
    ) {
      joined.push(`${current.trim()} ${next.trim()}`);
      index++;
      continue;
    }

    joined.push(current);
  }

  return joined;
}

/** `dnf versionlock list` rows: `openssl-libs-1:3.0.7-27.el9.*` (comments and blank lines skipped). */
export function parseDnfVersionlock(lines: readonly string[]): string[] {
  const names = new Set<string>();

  for (const line of lines) {
    const entry = line.trim().replace(/^!/, '');

    if (!entry || entry.startsWith('#') || /\s/.test(entry)) continue;

    const name = rpmNameFromNevra(entry);

    if (name) names.add(name);
  }

  return [...names];
}

/** `snap refresh --list`: header `Name Version Rev Size Publisher Notes`, then one row per snap. */
export function parseSnapRefreshList(lines: readonly string[]): UpdateManagerPendingUpdate[] {
  const updates: UpdateManagerPendingUpdate[] = [];

  for (const line of lines) {
    const columns = line.trim().split(/\s+/);

    if (columns.length < 2 || columns[0] === 'Name' || !/^[a-z0-9][a-z0-9-]*$/.test(columns[0])) continue;

    updates.push({
      name: columns[0],
      newVersion: columns[1],
      currentVersion: null,
      source: columns[4] ?? null,
      security: false,
      held: false,
    });
  }

  return updates;
}

/** `flatpak remote-ls --updates --columns=application,version,branch,origin` (tab separated). */
export function parseFlatpakUpdates(lines: readonly string[]): UpdateManagerPendingUpdate[] {
  const updates: UpdateManagerPendingUpdate[] = [];

  for (const line of lines) {
    const [application, version, branch, origin] = line.split('\t').map((value) => value?.trim() ?? '');

    if (!application || !/^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){2,}$/.test(application)) continue;

    updates.push({
      name: application,
      newVersion: version || branch || null,
      currentVersion: null,
      source: origin || null,
      security: false,
      held: false,
    });
  }

  return updates;
}

/** `brew outdated --json=v2`: formulae and casks with installed / current versions and the pin flag. */
export function parseBrewOutdated(json: string): {
  updates: UpdateManagerPendingUpdate[];
  held: string[];
  failed: boolean;
} {
  const start = json.indexOf('{');

  if (start < 0) {
    return { updates: [], held: [], failed: json.trim() !== '' };
  }

  try {
    const parsed = JSON.parse(json.slice(start)) as {
      formulae?: Array<{ name?: unknown; installed_versions?: unknown; current_version?: unknown; pinned?: unknown }>;
      casks?: Array<{ name?: unknown; installed_versions?: unknown; current_version?: unknown }>;
    };
    const updates: UpdateManagerPendingUpdate[] = [];
    const held: string[] = [];

    for (const entry of [...(parsed.formulae ?? []), ...(parsed.casks ?? [])]) {
      if (typeof entry?.name !== 'string' || !/^[a-z0-9][a-z0-9@+._-]*$/.test(entry.name)) continue;

      const installed = Array.isArray(entry.installed_versions)
        ? entry.installed_versions.filter((value): value is string => typeof value === 'string')
        : typeof entry.installed_versions === 'string'
          ? [entry.installed_versions]
          : [];
      const pinned = (entry as { pinned?: unknown }).pinned === true;

      if (pinned) held.push(entry.name);

      updates.push({
        name: entry.name,
        currentVersion: installed[installed.length - 1] ?? null,
        newVersion: typeof entry.current_version === 'string' ? entry.current_version : null,
        source: null,
        security: false,
        held: pinned,
      });
    }

    return { updates, held, failed: false };
  } catch {
    return { updates: [], held: [], failed: true };
  }
}

/** apt history log blocks (`Start-Date:` … `End-Date:`) and `dnf history list` table rows, newest first. */
export function parseUpdateManagerHistory(stdout: string | undefined): UpdateManagerHistoryEntry[] {
  const sections = splitSections(stdout);

  if (sections.has('apt-history')) {
    return parseAptHistory(sections.get('apt-history') ?? []);
  }

  if (sections.has('dnf-history')) {
    return parseDnfHistory(sections.get('dnf-history') ?? []);
  }

  return [];
}

function parseAptHistory(lines: readonly string[]): UpdateManagerHistoryEntry[] {
  const entries: UpdateManagerHistoryEntry[] = [];
  let current: UpdateManagerHistoryEntry | null = null;

  for (const line of lines) {
    const [key, ...rest] = line.split(': ');
    const value = rest.join(': ').trim();

    if (key === 'Start-Date') {
      current = {
        id: `apt-${entries.length}`,
        startedAt: toIsoOrNull(value.replace(/\s+/, 'T')),
        command: null,
        installed: 0,
        upgraded: 0,
        removed: 0,
        actions: null,
      };
      entries.push(current);
    } else if (current && key === 'Commandline') {
      current.command = value.slice(0, 300);
    } else if (current && key === 'Install') {
      current.installed += countAptPackages(value);
    } else if (current && key === 'Upgrade') {
      current.upgraded += countAptPackages(value);
    } else if (current && (key === 'Remove' || key === 'Purge')) {
      current.removed += countAptPackages(value);
    }
  }

  return entries
    .reverse()
    .slice(0, UPDATE_MANAGER_MAX_HISTORY_ENTRIES)
    .map((entry, index) => ({ ...entry, id: `apt-${index}` }));
}

/** `pkg:arch (1.0, 1.1), other:arch (2.0)`: commas outside parentheses separate the packages. */
function countAptPackages(value: string): number {
  return value
    .replace(/\([^)]*\)/g, '')
    .split(',')
    .filter((part) => part.trim() !== '').length;
}

function parseDnfHistory(lines: readonly string[]): UpdateManagerHistoryEntry[] {
  const entries: UpdateManagerHistoryEntry[] = [];

  for (const line of lines) {
    const columns = line.split('|').map((value) => value.trim());

    if (columns.length < 5 || !/^\d+$/.test(columns[0])) continue;

    const altered = Number.parseInt(columns[4], 10);
    const actions = columns[3] || null;

    entries.push({
      id: `dnf-${columns[0]}`,
      command: columns[1] ? columns[1].slice(0, 300) : null,
      startedAt: toIsoOrNull(columns[2].replace(' ', 'T')),
      installed: /Install/i.test(actions ?? '') ? altered || 0 : 0,
      upgraded: /Upgrade|Update/i.test(actions ?? '') ? altered || 0 : 0,
      removed: /Removed|Erase/i.test(actions ?? '') ? altered || 0 : 0,
      actions,
    });
  }

  return entries.slice(0, UPDATE_MANAGER_MAX_HISTORY_ENTRIES);
}

function probe(
  manager: UpdateManagerPackageManager,
  updates: UpdateManagerPendingUpdate[],
  held: string[],
  heldTruncated: boolean,
): UpdateManagerManagerProbe {
  const capped = capList(updates, UPDATE_MANAGER_MAX_UPDATES_PER_MANAGER);

  return {
    manager,
    updates: capped.items,
    held,
    listingFailed: false,
    truncated: capped.truncated || heldTruncated,
  };
}

function capList<T>(items: T[], max: number): { items: T[]; truncated: boolean } {
  return items.length > max ? { items: items.slice(0, max), truncated: true } : { items, truncated: false };
}

function isPlainToken(value: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9_.+:@-]*$/.test(value.trim());
}

function emptyToNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';

  return trimmed ? trimmed.slice(0, 200) : null;
}

function toIsoOrNull(value: string): string | null {
  const parsed = Date.parse(value);

  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}
