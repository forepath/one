import type { UpdateManagerPendingUpdate } from '../types/update-manager-host.types';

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
