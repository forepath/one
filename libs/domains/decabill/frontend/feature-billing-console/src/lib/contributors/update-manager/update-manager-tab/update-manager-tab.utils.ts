import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import { UPDATE_MANAGER_MAX_PACKAGES } from '../update-manager.constants';
import type {
  UpdateManagerManager,
  UpdateManagerRun,
  UpdateManagerRunStatus,
  UpdateManagerSelection,
} from '../update-manager.types';

/** One row of the list on the left. */
export interface UpdateManagerRow {
  ref: UpdateManagerSelection;
  title: string;
  meta: string | null;
  /** Object state (tinted tone badge), e.g. up to date, read only, task status. */
  state: { label: string; tone: FpcBadgeTone } | null;
  /** Counter (bordered metadata chip at the row end); `warning` tints it for security updates. */
  counter?: { label: string; tone: 'warning' | null } | null;
  /** Lower-case text the search matches against. */
  haystack: string;
}

export interface UpdateManagerRowGroup {
  type: 'managers' | 'runs';
  title: string;
  rows: UpdateManagerRow[];
  /** Rows before the search narrowed them. */
  total: number;
}

/** Groups in a fixed order; empty groups are dropped while a search is active. */
export function buildRowGroups(
  groups: Array<{ type: UpdateManagerRowGroup['type']; title: string; rows: UpdateManagerRow[] }>,
  query: string,
): UpdateManagerRowGroup[] {
  const needle = query.trim().toLowerCase();

  return groups
    .map((group) => ({
      ...group,
      total: group.rows.length,
      rows: needle ? group.rows.filter((row) => row.haystack.includes(needle)) : group.rows,
    }))
    .filter((group) => group.rows.length > 0 || (!needle && group.type === 'managers'));
}

/** Badge of a package manager: security updates (warning), other updates (info), up to date (success). */
export function managerTone(manager: UpdateManagerManager): FpcBadgeTone {
  if (manager.listingFailed) return 'neutral';

  if (manager.securityCount > 0) return 'warning';

  return manager.pendingCount > 0 ? 'info' : 'success';
}

export function runTone(status: UpdateManagerRunStatus): FpcBadgeTone {
  switch (status) {
    case 'running':
      return 'info';
    case 'completed':
      return 'success';
    default:
      return 'danger';
  }
}

/** Package names typed into the dialog: whitespace or comma separated, unique, at most 200. */
export function parsePackageNames(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,]+/)
        .map((name) => name.trim())
        .filter((name) => name !== ''),
    ),
  ].slice(0, UPDATE_MANAGER_MAX_PACKAGES);
}

/** Coarse check of the typed names (the API checks the manager's exact format). */
export function packageNamesValid(names: readonly string[]): boolean {
  return names.length > 0 && names.every((name) => /^[A-Za-z0-9][A-Za-z0-9@+._-]{0,254}$/.test(name));
}

export function isSameSelection(a: UpdateManagerSelection | null, b: UpdateManagerSelection | null): boolean {
  return !!a && !!b && a.type === b.type && a.id === b.id;
}

/** Newest run first; running ones always on top. */
export function sortRuns(runs: readonly UpdateManagerRun[]): UpdateManagerRun[] {
  return [...runs].sort((a, b) => {
    if ((a.status === 'running') !== (b.status === 'running')) return a.status === 'running' ? -1 : 1;

    return Date.parse(b.startedAt) - Date.parse(a.startedAt);
  });
}
