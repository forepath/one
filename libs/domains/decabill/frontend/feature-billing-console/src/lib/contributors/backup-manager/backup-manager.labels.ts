import type { HttpErrorResponse } from '@angular/common/http';

import type {
  Backup,
  BackupContents,
  BackupFullInterval,
  BackupPlanState,
  BackupRestoreScope,
  BackupRestoreStatus,
  BackupSchedule,
  BackupTarget,
  BackupTargetType,
} from './backup-manager.types';

export type BackupTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export function targetTypeLabels(): Record<BackupTargetType, string> {
  return {
    s3: $localize`:@@featureBackups-typeS3:S3 storage`,
    sftp: 'SFTP',
    ftps: 'FTPS',
    ftp: $localize`:@@featureBackups-typeFtp:FTP (unencrypted)`,
    webdav: 'WebDAV',
  };
}

/** Type for lists; marks targets that are reached over http. */
export function targetTypeText(target: Pick<BackupTarget, 'type' | 'unencrypted'>): string {
  const label = targetTypeLabels()[target.type];

  return target.unencrypted && target.type !== 'ftp'
    ? $localize`:@@featureBackups-typeUnencrypted:${label}:type: (unencrypted)`
    : label;
}

/** Where a target points to, without login data. */
export function targetAddress(target: Pick<BackupTarget, 'type' | 'config'>): string {
  const { config, type } = target;
  const path = config.path ? `/${config.path.replace(/^\//, '')}` : '';

  if (type === 's3') return `${config.endpoint ? `${config.endpoint}/` : ''}${config.bucket ?? ''}${path}`;

  if (type === 'webdav') return `${config.url ?? ''}${path}`;

  return `${config.host ?? ''}${config.port ? `:${config.port}` : ''}${path}`;
}

export function planStateLabels(): Record<BackupPlanState, string> {
  return {
    ok: $localize`:@@featureBackups-stateOk:Up to date`,
    waiting_target: $localize`:@@featureBackups-stateWaitingTarget:Waiting for a target`,
    disabled: $localize`:@@featureBackups-stateDisabled:Paused`,
    never_run: $localize`:@@featureBackups-stateNeverRun:First backup pending`,
    failed: $localize`:@@featureBackups-stateFailed:Failed`,
    overdue: $localize`:@@featureBackups-stateOverdue:Overdue`,
    running: $localize`:@@featureBackups-stateRunning:Running`,
  };
}

export const PLAN_STATE_TONES: Record<BackupPlanState, BackupTone> = {
  ok: 'success',
  waiting_target: 'warning',
  disabled: 'neutral',
  never_run: 'info',
  failed: 'danger',
  overdue: 'warning',
  running: 'info',
};

export function statusLabels(): Record<BackupRestoreStatus, string> {
  return {
    waiting: $localize`:@@featureBackups-statusWaiting:Safety backup running`,
    queued: $localize`:@@featureBackups-statusQueued:Queued`,
    running: $localize`:@@featureBackups-statusRunning:Running`,
    finishing: $localize`:@@featureBackups-statusFinishing:Server restarting`,
    succeeded: $localize`:@@featureBackups-statusSucceeded:Completed`,
    warning: $localize`:@@featureBackups-statusWarning:Completed with notes`,
    failed: $localize`:@@featureBackups-statusFailed:Failed`,
    canceled: $localize`:@@featureBackups-statusCanceled:Canceled`,
  };
}

export const STATUS_TONES: Record<BackupRestoreStatus, BackupTone> = {
  waiting: 'info',
  queued: 'info',
  running: 'info',
  finishing: 'info',
  succeeded: 'success',
  warning: 'warning',
  failed: 'danger',
  canceled: 'neutral',
};

export function isOpenStatus(status: BackupRestoreStatus): boolean {
  return ['waiting', 'queued', 'running', 'finishing'].includes(status);
}

export function isUsableBackup(backup: Pick<Backup, 'status' | 'deleting'>): boolean {
  return !backup.deleting && (backup.status === 'succeeded' || backup.status === 'warning');
}

export function scopeLabels(): Record<BackupRestoreScope, string> {
  return {
    server: $localize`:@@featureBackups-scopeServer:Entire server`,
    files: $localize`:@@featureBackups-scopeFiles:Files and folders`,
    projects: $localize`:@@featureBackups-scopeProjects:Compose projects and applications`,
    volumes: $localize`:@@featureBackups-scopeVolumes:Docker volumes`,
    dump: $localize`:@@featureBackups-scopeDump:Database exports as files`,
  };
}

export function fullIntervalLabels(): Record<BackupFullInterval, string> {
  return {
    never: $localize`:@@featureBackups-fullNever:Never`,
    weekly: $localize`:@@featureBackups-fullWeekly:Every week`,
    monthly: $localize`:@@featureBackups-fullMonthly:Every month`,
    quarterly: $localize`:@@featureBackups-fullQuarterly:Every three months`,
  };
}

/** Weekday names of the console language, 1 = Monday. */
export function weekdayNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });

  return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2024, 0, index + 1))));
}

export function scheduleText(schedule: BackupSchedule, locale: string): string {
  const { time } = schedule;

  switch (schedule.frequency) {
    case 'hourly': {
      const hours = schedule.everyHours ?? 1;

      return $localize`:@@featureBackups-scheduleHourly:Every ${hours}:hours: hours`;
    }

    case 'weekly': {
      const day = weekdayNames(locale)[(schedule.weekday ?? 1) - 1];

      return $localize`:@@featureBackups-scheduleWeekly:${day}:day:, ${time}:time:`;
    }

    case 'monthly': {
      const day = schedule.dayOfMonth ?? 1;

      return $localize`:@@featureBackups-scheduleMonthly:Monthly on day ${day}:day:, ${time}:time:`;
    }

    default:
      return $localize`:@@featureBackups-scheduleDaily:Daily, ${time}:time:`;
  }
}

export function contentsText(contents: BackupContents): string {
  if (contents.entireServer) return scopeLabels().server;

  const count = (value: number, one: string, many: string) => (value === 0 ? [] : [value === 1 ? one : many]);
  const { paths, projects, volumes, applications } = contents;

  return [
    ...count(
      paths.length,
      $localize`:@@featureBackups-countOneFolder:1 folder`,
      $localize`:@@featureBackups-countFolders:${paths.length}:count: folders`,
    ),
    ...count(
      applications.length,
      $localize`:@@featureBackups-countOneApp:1 application`,
      $localize`:@@featureBackups-countApps:${applications.length}:count: applications`,
    ),
    ...count(
      projects.length,
      $localize`:@@featureBackups-countOneProject:1 project`,
      $localize`:@@featureBackups-countProjects:${projects.length}:count: projects`,
    ),
    ...count(
      volumes.length,
      $localize`:@@featureBackups-countOneVolume:1 volume`,
      $localize`:@@featureBackups-countVolumes:${volumes.length}:count: volumes`,
    ),
  ].join(', ');
}

/** Reasons of failed backups, restores and connection tests. */
export function backupReasonText(code: string | null | undefined): string {
  switch (code) {
    case null:
    case undefined:
      return '';
    case 'target_missing':
      return $localize`:@@featureBackups-errTargetMissing:There is no backup target.`;
    case 'target_unreachable':
      return $localize`:@@featureBackups-errTargetUnreachable:The target cannot be reached.`;
    case 'target_login_failed':
      return $localize`:@@featureBackups-errTargetLogin:The target did not accept the login data.`;
    case 'target_host_key_mismatch':
      return $localize`:@@featureBackups-errTargetHostKey:The target identified itself with another host key than the stored one.`;
    case 'target_not_writable':
      return $localize`:@@featureBackups-errTargetNotWritable:The target cannot be written to.`;
    case 'target_certificate_invalid':
      return $localize`:@@featureBackups-errTargetCertificate:The certificate of the target is not valid.`;
    case 'set_missing':
      return $localize`:@@featureBackups-errSetMissing:The backup data was not found on the target.`;
    case 'wrong_password':
      return $localize`:@@featureBackups-errWrongPassword:The backup data on the target cannot be decrypted.`;
    case 'tools_missing':
      return $localize`:@@featureBackups-errToolsMissing:The backup tools are not installed on the server yet.`;
    case 'server_unreachable':
      return $localize`:@@featureBackups-errServerUnreachable:The server cannot be reached.`;
    case 'server_busy':
      return $localize`:@@featureBackups-errServerBusy:Another backup or restore is running on the server.`;
    case 'nothing_to_back_up':
      return $localize`:@@featureBackups-errNothing:Nothing of the selection exists on the server.`;
    case 'check_failed':
      return $localize`:@@featureBackups-errCheck:The check of the backup data on the target found errors. The next backup starts a new complete copy.`;
    case 'no_space':
      return $localize`:@@featureBackups-errNoSpace:There is not enough free space.`;
    case 'os_mismatch':
      return $localize`:@@featureBackups-errOsMismatch:The destination runs another operating system version than the backup.`;
    case 'project_exists':
      return $localize`:@@featureBackups-errProjectExists:A project or volume with this name already exists on the destination. Allow replacing it to continue.`;
    case 'docker_missing':
      return $localize`:@@featureBackups-errDockerMissing:Docker does not run on the server.`;
    case 'restore_failed':
      return $localize`:@@featureBackups-errRestoreFailed:The restore did not complete. The log shows the details.`;
    case 'safety_backup_failed':
      return $localize`:@@featureBackups-errSafetyBackup:The backup before the restore failed. Nothing was changed.`;
    case 'interrupted':
      return $localize`:@@featureBackups-errInterrupted:The task was interrupted, for example by a restart of the server.`;
    case 'timeout':
      return $localize`:@@featureBackups-errTimeout:The task took too long and was stopped.`;
    default:
      return $localize`:@@featureBackups-errBackupFailed:The backup did not complete. The log shows the details.`;
  }
}

/** Notes of a backup or restore (`code:detail`). */
export function backupWarningText(warning: string): string {
  const [code, ...rest] = warning.split(':');
  const detail = rest.join(':');

  switch (code) {
    case 'volume_missing':
      return $localize`:@@featureBackups-warnVolumeMissing:Volume not found: ${detail}:name:`;
    case 'project_missing':
      return $localize`:@@featureBackups-warnProjectMissing:Project not found: ${detail}:name:`;
    case 'path_missing':
      return $localize`:@@featureBackups-warnPathMissing:Folder not found: ${detail}:name:`;
    case 'dump_failed':
      return $localize`:@@featureBackups-warnDumpFailed:The databases of ${detail}:name: could not be exported. Their files are part of the backup.`;
    case 'files_unreadable':
      return $localize`:@@featureBackups-warnFilesUnreadable:Files that could not be read: ${detail}:count:`;
    case 'container_not_started':
      return $localize`:@@featureBackups-warnContainerNotStarted:Container did not start again: ${detail}:name:`;
    case 'container_not_stopped':
      return $localize`:@@featureBackups-warnContainerNotStopped:Container could not be stopped: ${detail}:name:`;
    case 'project_not_started':
      return $localize`:@@featureBackups-warnProjectNotStarted:Project did not start: ${detail}:name:`;
    case 'import_failed':
      return $localize`:@@featureBackups-warnImportFailed:The database export of ${detail}:name: could not be imported. The copied database files were kept.`;
    case 'files_not_restored':
      return $localize`:@@featureBackups-warnFilesNotRestored:Files that could not be restored: ${detail}:count:`;
    case 'mounts_not_restored':
      return $localize`:@@featureBackups-warnMountsNotRestored:Files of attached disks were left out. Restore this folder separately: ${detail}:name:`;
    case 'docker_not_running':
      return $localize`:@@featureBackups-warnDockerNotRunning:Docker did not start after the restart.`;
    default:
      return warning;
  }
}

/** Message of an API error in the console language where the code is known. */
export function backupErrorMessage(error: unknown): string {
  const body = (error as HttpErrorResponse)?.error as { code?: string; message?: string | string[] } | null;

  switch (body?.code) {
    case 'target_in_use':
      return $localize`:@@featureBackups-apiTargetInUse:Backup plans use this target. Choose another target for them first.`;
    case 'target_busy':
      return $localize`:@@featureBackups-apiTargetBusy:A backup or restore is using this target.`;
    case 'credentials_required':
      return $localize`:@@featureBackups-apiCredentialsRequired:Enter the login data again when the address of the target changes.`;
    case 'backup_running':
      return $localize`:@@featureBackups-apiBackupRunning:A backup is running. Wait for it or cancel it first.`;
    case 'backup_in_use':
      return $localize`:@@featureBackups-apiBackupInUse:A restore is using this backup.`;
    case 'restore_running':
      return $localize`:@@featureBackups-apiRestoreRunning:A restore to this service is already running.`;
    case 'restore_started':
      return $localize`:@@featureBackups-apiRestoreStarted:The restore has already started and cannot be canceled.`;
    case 'no_server':
      return $localize`:@@featureBackups-apiNoServer:None of your services with backups can reach the target. You can remove the entry only and delete the data on the target yourself.`;
    case 'system_folder':
      return $localize`:@@featureBackups-apiSystemFolder:System folders cannot be restored to their original place. Choose another folder.`;
    case 'folder_not_allowed':
      return $localize`:@@featureBackups-apiFolderNotAllowed:This folder is not allowed. Choose another one.`;
    case 'target_missing':
    case 'target_unreachable':
    case 'target_login_failed':
    case 'target_host_key_mismatch':
    case 'target_certificate_invalid':
    case 'set_missing':
    case 'wrong_password':
    case 'tools_missing':
    case 'server_unreachable':
    case 'server_busy':
      return backupReasonText(body.code);
  }

  if (Array.isArray(body?.message)) return body.message.join('\n');

  return body?.message || $localize`:@@featureBackups-genericError:The request failed. Please try again.`;
}
