import type { FpcBadgeTone, FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  AntivirusFindingState,
  AntivirusScan,
  AntivirusSchedule,
  AntivirusSignatureState,
  AntivirusStatus,
} from '../types/antivirus.types';
import { scanStatusTone } from '../utils/antivirus-tab.utils';

/** Labels that several parts of the tab use. */
export const ANTIVIRUS_LABELS = {
  cancelScan: $localize`:@@antivirus-cancelScan:Stop scan`,
  quarantine: $localize`:@@antivirus-quarantine:Move to quarantine`,
  deleteFile: $localize`:@@antivirus-deleteFile:Delete file`,
  restore: $localize`:@@antivirus-restore:Restore`,
  findingActions: $localize`:@@antivirus-findingActionsAria:Finding actions`,
} as const;

export const ANTIVIRUS_WEEKDAYS: readonly { value: string; label: string }[] = [
  { value: '1', label: $localize`:@@antivirus-weekdayMon:Monday` },
  { value: '2', label: $localize`:@@antivirus-weekdayTue:Tuesday` },
  { value: '3', label: $localize`:@@antivirus-weekdayWed:Wednesday` },
  { value: '4', label: $localize`:@@antivirus-weekdayThu:Thursday` },
  { value: '5', label: $localize`:@@antivirus-weekdayFri:Friday` },
  { value: '6', label: $localize`:@@antivirus-weekdaySat:Saturday` },
  { value: '7', label: $localize`:@@antivirus-weekdaySun:Sunday` },
];

export function signatureStateLabel(state: AntivirusSignatureState): FpcTableState {
  switch (state) {
    case 'current':
      return {
        label: $localize`:@@antivirus-signaturesCurrent:Up to date`,
        tone: 'success',
        icon: 'check-circle-fill',
      };
    case 'outdated':
      return {
        label: $localize`:@@antivirus-signaturesOutdated:Outdated`,
        tone: 'warning',
        icon: 'exclamation-triangle-fill',
      };
    default:
      return {
        label: $localize`:@@antivirus-signaturesMissing:No signatures`,
        tone: 'danger',
        icon: 'x-octagon-fill',
      };
  }
}

export function scanStateLabel(scan: Pick<AntivirusScan, 'status' | 'infectedFiles'>): FpcTableState {
  const tone = scanStatusTone(scan);

  switch (scan.status) {
    case 'running':
      return { label: $localize`:@@antivirus-scanRunning:Running`, tone, icon: 'arrow-repeat' };
    case 'failed':
      return { label: $localize`:@@antivirus-scanFailed:Failed`, tone, icon: 'x-circle-fill' };
    case 'canceled':
      return { label: $localize`:@@antivirus-scanCanceled:Stopped`, tone, icon: 'stop-circle' };
    default:
      return scan.infectedFiles > 0
        ? {
            label: $localize`:@@antivirus-scanInfected:${scan.infectedFiles}:count: infected`,
            tone,
            icon: 'bug-fill',
          }
        : { label: $localize`:@@antivirus-scanClean:Clean`, tone, icon: 'check-circle-fill' };
  }
}

export function findingStateLabel(state: AntivirusFindingState): { label: string; tone: FpcBadgeTone } {
  switch (state) {
    case 'quarantined':
      return { label: $localize`:@@antivirus-findingQuarantined:Quarantined`, tone: 'warning' };
    case 'deleted':
      return { label: $localize`:@@antivirus-findingDeleted:Deleted`, tone: 'neutral' };
    case 'missing':
      return { label: $localize`:@@antivirus-findingMissing:File gone`, tone: 'neutral' };
    default:
      return { label: $localize`:@@antivirus-findingDetected:Detected`, tone: 'danger' };
  }
}

export function scanKindLabel(scan: Pick<AntivirusScan, 'kind'>): string {
  return scan.kind === 'scheduled'
    ? $localize`:@@antivirus-kindScheduled:Scheduled`
    : $localize`:@@antivirus-kindManual:Manually`;
}

export function scanTargetLabel(paths: readonly string[]): string {
  return paths.length === 0 ? $localize`:@@antivirus-targetFull:Whole system` : paths.join(', ');
}

export function updaterLabel({ updater }: Pick<AntivirusStatus, 'updater'>): string {
  if (!updater.active) return $localize`:@@antivirus-updaterInactive:Not running`;

  return updater.checksPerDay != null
    ? $localize`:@@antivirus-updaterActiveChecks:Active, ${updater.checksPerDay}:checks: checks per day`
    : $localize`:@@antivirus-updaterActive:Active`;
}

export function scannerLabel({ scannerMode, daemon }: Pick<AntivirusStatus, 'scannerMode' | 'daemon'>): string {
  if (scannerMode !== 'daemon') {
    return $localize`:@@antivirus-scannerOnDemand:On demand (each scan loads the signatures)`;
  }

  return daemon.active
    ? $localize`:@@antivirus-scannerDaemonActive:Resident scanner (running)`
    : $localize`:@@antivirus-scannerDaemonStopped:Resident scanner (not running, scans load the signatures)`;
}

export function scheduleLabel({ frequency, time, weekday }: AntivirusSchedule): string {
  if (frequency === 'off') return $localize`:@@antivirus-scheduleOff:Off`;

  if (frequency === 'daily') return $localize`:@@antivirus-scheduleDaily:Daily at ${time}:time:`;

  const day = ANTIVIRUS_WEEKDAYS.find(({ value }) => value === String(weekday))?.label ?? '';

  return $localize`:@@antivirus-scheduleWeekly:Weekly on ${day}:weekday: at ${time}:time:`;
}

export function scanPathsErrorLabel(error: 'invalid' | 'tooMany' | null): string | null {
  if (error === 'tooMany') return $localize`:@@antivirus-pathsTooMany:At most 16 paths.`;

  if (error === 'invalid') {
    return $localize`:@@antivirus-pathsInvalid:Absolute paths only (starting with /), without spaces, . or .. segments.`;
  }

  return null;
}
