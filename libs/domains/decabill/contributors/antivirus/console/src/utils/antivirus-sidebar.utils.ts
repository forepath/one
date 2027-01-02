import { fpcFormatDateTime } from '@forepath/shared/frontend/ui-components';

import {
  scanKindLabel,
  scanStateLabel,
  scanTargetLabel,
  scheduleLabel,
  signatureStateLabel,
} from '../labels/antivirus.labels';
import type { AntivirusSidebarGroup, AntivirusSidebarRow } from '../types/antivirus-tab.types';
import type { AntivirusOverview, AntivirusScan, AntivirusSelection, AntivirusStatus } from '../types/antivirus.types';

import { filterScans, signatureState } from './antivirus-tab.utils';

export function isSameSelection(a: AntivirusSelection | null, b: AntivirusSelection): boolean {
  if (a?.type !== b.type) return false;

  return a.type !== 'scan' || (b.type === 'scan' && a.id === b.id);
}

function statusRow(status: AntivirusStatus): AntivirusSidebarRow {
  const daily = status.databases.find(({ name }) => name === 'daily');

  return {
    selection: { type: 'status' },
    title: 'ClamAV',
    meta: daily?.version
      ? $localize`:@@antivirus-statusRowMeta:Signatures ${daily.version}:version:`
      : status.engineVersion,
    count: null,
    state: signatureStateLabel(signatureState(status)),
    testId: 'antivirus-row-status',
  };
}

function scanRow(scan: AntivirusScan, locale: string): AntivirusSidebarRow {
  return {
    selection: { type: 'scan', id: scan.id },
    title: fpcFormatDateTime(scan.startedAt, locale, scan.startedAt),
    meta: `${scanKindLabel(scan)}, ${scanTargetLabel(scan.paths)}`,
    count: scan.infectedFiles > 0 ? scan.infectedFiles : null,
    state: scanStateLabel(scan),
    testId: 'antivirus-row-scan',
  };
}

function scanWords(scan: AntivirusScan, locale: string): string {
  const { title } = scanRow(scan, locale);

  return `${title} ${scanKindLabel(scan)} ${scanTargetLabel(scan.paths)} ${scanStateLabel(scan).label}`;
}

/** Sections that match the search. Without a search the scans are listed even if there are none yet. */
export function buildSidebarGroups(
  overview: AntivirusOverview | null,
  search: string,
  locale: string,
): AntivirusSidebarGroup[] {
  if (!overview?.status.installed) return [];

  const { status } = overview;
  const query = search.trim().toLowerCase();
  const scans = filterScans(overview.scans, query, (scan) => scanWords(scan, locale));
  const isMatch = ({ title, meta }: AntivirusSidebarRow): boolean =>
    !query || `${title} ${meta ?? ''}`.toLowerCase().includes(query);
  const groups: AntivirusSidebarGroup[] = [
    { key: 'status', title: $localize`:@@antivirus-groupStatus:Status`, rows: [statusRow(status)] },
    {
      key: 'quarantine',
      title: $localize`:@@antivirus-groupQuarantine:Quarantine`,
      rows: [
        {
          selection: { type: 'quarantine' },
          title: $localize`:@@antivirus-quarantineRow:Quarantined files`,
          meta: null,
          count: status.quarantineCount,
          state: null,
          testId: 'antivirus-row-quarantine',
        },
      ],
    },
    {
      key: 'schedule',
      title: $localize`:@@antivirus-groupSchedule:Schedule`,
      rows: [
        {
          selection: { type: 'schedule' },
          title: $localize`:@@antivirus-scheduleRow:Scheduled scans`,
          meta: scheduleLabel(status.schedule),
          count: null,
          state: null,
          testId: 'antivirus-row-schedule',
        },
      ],
    },
  ];
  const [statusGroup, ...others] = groups.map((group) => ({ ...group, rows: group.rows.filter(isMatch) }));
  const scanGroup: AntivirusSidebarGroup = {
    key: 'scans',
    title: $localize`:@@antivirus-groupScans:Scans`,
    rows: scans.map((scan) => scanRow(scan, locale)),
  };

  return [statusGroup, scanGroup, ...others].filter(({ key, rows }) => rows.length > 0 || (key === 'scans' && !query));
}
