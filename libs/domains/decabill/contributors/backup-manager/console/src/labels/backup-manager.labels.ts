import type {
  BackupContents,
  BackupFullInterval,
  BackupPlanState,
  BackupRestoreScope,
  BackupRestoreStatus,
  BackupSchedule,
  BackupTarget,
  BackupTargetType,
} from '../types/backup-manager.types';
import { weekdayNames } from '../utils/backup-format.utils';

export function targetTypeLabels(): Record<BackupTargetType, string> {
  return {
    s3: $localize`:@@backup-manager-typeS3:S3 storage`,
    sftp: 'SFTP',
    ftps: 'FTPS',
    ftp: $localize`:@@backup-manager-typeFtp:FTP (unencrypted)`,
    webdav: 'WebDAV',
  };
}

/** Type for lists; marks targets that are reached over http. */
export function targetTypeText(target: Pick<BackupTarget, 'type' | 'unencrypted'>): string {
  const label = targetTypeLabels()[target.type];

  return target.unencrypted && target.type !== 'ftp'
    ? $localize`:@@backup-manager-typeUnencrypted:${label}:type: (unencrypted)`
    : label;
}

export function planStateLabels(): Record<BackupPlanState, string> {
  return {
    ok: $localize`:@@backup-manager-stateOk:Up to date`,
    waiting_target: $localize`:@@backup-manager-stateWaitingTarget:Waiting for a target`,
    disabled: $localize`:@@backup-manager-stateDisabled:Paused`,
    never_run: $localize`:@@backup-manager-stateNeverRun:First backup pending`,
    failed: $localize`:@@backup-manager-stateFailed:Failed`,
    overdue: $localize`:@@backup-manager-stateOverdue:Overdue`,
    running: $localize`:@@backup-manager-stateRunning:Running`,
  };
}

export function statusLabels(): Record<BackupRestoreStatus, string> {
  return {
    waiting: $localize`:@@backup-manager-statusWaiting:Safety backup running`,
    queued: $localize`:@@backup-manager-statusQueued:Queued`,
    running: $localize`:@@backup-manager-statusRunning:Running`,
    finishing: $localize`:@@backup-manager-statusFinishing:Server restarting`,
    succeeded: $localize`:@@backup-manager-statusSucceeded:Completed`,
    warning: $localize`:@@backup-manager-statusWarning:Completed with notes`,
    failed: $localize`:@@backup-manager-statusFailed:Failed`,
    canceled: $localize`:@@backup-manager-statusCanceled:Canceled`,
  };
}

export function scopeLabels(): Record<BackupRestoreScope, string> {
  return {
    server: $localize`:@@backup-manager-scopeServer:Entire server`,
    files: $localize`:@@backup-manager-scopeFiles:Files and folders`,
    projects: $localize`:@@backup-manager-scopeProjects:Compose projects and applications`,
    volumes: $localize`:@@backup-manager-scopeVolumes:Docker volumes`,
    dump: $localize`:@@backup-manager-scopeDump:Database exports as files`,
  };
}

export function fullIntervalLabels(): Record<BackupFullInterval, string> {
  return {
    never: $localize`:@@backup-manager-fullNever:Never`,
    weekly: $localize`:@@backup-manager-fullWeekly:Every week`,
    monthly: $localize`:@@backup-manager-fullMonthly:Every month`,
    quarterly: $localize`:@@backup-manager-fullQuarterly:Every three months`,
  };
}

export function scheduleText(schedule: BackupSchedule, locale: string): string {
  const { time } = schedule;

  switch (schedule.frequency) {
    case 'hourly': {
      const hours = schedule.everyHours ?? 1;

      return $localize`:@@backup-manager-scheduleHourly:Every ${hours}:hours: hours`;
    }

    case 'weekly': {
      const day = weekdayNames(locale)[(schedule.weekday ?? 1) - 1];

      return $localize`:@@backup-manager-scheduleWeekly:${day}:day:, ${time}:time:`;
    }

    case 'monthly': {
      const day = schedule.dayOfMonth ?? 1;

      return $localize`:@@backup-manager-scheduleMonthly:Monthly on day ${day}:day:, ${time}:time:`;
    }

    default:
      return $localize`:@@backup-manager-scheduleDaily:Daily, ${time}:time:`;
  }
}

export function contentsText(contents: BackupContents): string {
  if (contents.entireServer) return scopeLabels().server;

  const count = (value: number, one: string, many: string): string[] => (value === 0 ? [] : [value === 1 ? one : many]);
  const { paths, projects, volumes, applications } = contents;

  return [
    ...count(
      paths.length,
      $localize`:@@backup-manager-countOneFolder:1 folder`,
      $localize`:@@backup-manager-countFolders:${paths.length}:count: folders`,
    ),
    ...count(
      applications.length,
      $localize`:@@backup-manager-countOneApp:1 application`,
      $localize`:@@backup-manager-countApps:${applications.length}:count: applications`,
    ),
    ...count(
      projects.length,
      $localize`:@@backup-manager-countOneProject:1 project`,
      $localize`:@@backup-manager-countProjects:${projects.length}:count: projects`,
    ),
    ...count(
      volumes.length,
      $localize`:@@backup-manager-countOneVolume:1 volume`,
      $localize`:@@backup-manager-countVolumes:${volumes.length}:count: volumes`,
    ),
  ].join(', ');
}

export function pauseText(seconds: number): string {
  return $localize`:@@backup-manager-seconds:${seconds}:count: s`;
}
