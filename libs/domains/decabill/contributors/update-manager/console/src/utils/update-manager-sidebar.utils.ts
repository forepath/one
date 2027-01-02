import { runStateLabel, runTitle, UPDATE_MANAGER_MANAGER_LABELS } from '../labels/update-manager.labels';
import type { UpdateManagerRow, UpdateManagerRowGroup } from '../types/update-manager-tab.types';
import type {
  UpdateManagerManager,
  UpdateManagerOverview,
  UpdateManagerRun,
  UpdateManagerUnsupportedManager,
} from '../types/update-manager.types';

import { formatDateTime } from './update-manager-facts.utils';
import { buildRowGroups, managerTone, sortRuns } from './update-manager-tab.utils';

function managerRow(manager: UpdateManagerManager): UpdateManagerRow {
  const label = UPDATE_MANAGER_MANAGER_LABELS[manager.manager];
  // Pending updates are a counter (at the row end); "not checked" and "up to date" are states (icon badge).
  const state = manager.listingFailed
    ? $localize`:@@update-manager-listingFailed:Not checked`
    : manager.pendingCount === 0
      ? $localize`:@@update-manager-upToDate:Up to date`
      : null;
  const meta =
    manager.securityCount > 0
      ? $localize`:@@update-manager-rowMetaSecurity:${manager.pendingCount}:count: updates, ${manager.securityCount}:security: security`
      : $localize`:@@update-manager-rowMetaUpdates:${manager.pendingCount}:count: updates`;

  return {
    ref: { type: 'manager', id: manager.manager },
    title: label,
    meta,
    state: state
      ? {
          label: state,
          tone: managerTone(manager),
          icon: manager.listingFailed ? 'question-circle' : 'check-circle-fill',
        }
      : null,
    counter: state ? null : { label: String(manager.pendingCount), tone: manager.securityCount > 0 ? 'warning' : null },
    haystack: `${manager.manager} ${label}`.toLowerCase(),
  };
}

function unsupportedRow(manager: UpdateManagerUnsupportedManager): UpdateManagerRow {
  const label = UPDATE_MANAGER_MANAGER_LABELS[manager];

  return {
    ref: { type: 'unsupported', id: manager },
    title: label,
    meta: $localize`:@@update-manager-rowMetaUnsupported:Detected, not managed`,
    state: { label: $localize`:@@update-manager-readOnly:Read only`, tone: 'neutral', icon: 'lock' },
    haystack: `${manager} ${label}`.toLowerCase(),
  };
}

function runRow(run: UpdateManagerRun, locale: string): UpdateManagerRow {
  const title = runTitle(run);
  const manager = run.manager ? UPDATE_MANAGER_MANAGER_LABELS[run.manager] : null;

  return {
    ref: { type: 'run', id: run.id },
    title,
    meta: [manager, formatDateTime(run.startedAt, locale)].filter(Boolean).join(', '),
    state: runStateLabel(run),
    haystack: `${title} ${manager ?? ''} ${run.packages.join(' ')}`.toLowerCase(),
  };
}

/** Package managers and tasks that match the search. */
export function buildSidebarGroups(
  overview: UpdateManagerOverview | null,
  runs: readonly UpdateManagerRun[],
  search: string,
  locale: string,
): UpdateManagerRowGroup[] {
  return buildRowGroups(
    [
      {
        type: 'managers',
        title: $localize`:@@update-manager-groupManagers:Package managers`,
        rows: [
          ...(overview?.managers ?? []).map((manager) => managerRow(manager)),
          ...(overview?.unsupportedManagers ?? []).map((manager) => unsupportedRow(manager)),
        ],
      },
      {
        type: 'runs',
        title: $localize`:@@update-manager-groupRuns:Update tasks`,
        rows: sortRuns(runs).map((run) => runRow(run, locale)),
      },
    ],
    search,
  );
}
