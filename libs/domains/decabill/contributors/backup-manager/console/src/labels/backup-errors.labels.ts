/** Reasons of failed backups, restores and connection tests. */
export function backupReasonText(code: string | null | undefined): string {
  switch (code) {
    case null:
    case undefined:
      return '';
    case 'target_missing':
      return $localize`:@@backup-manager-errTargetMissing:There is no backup target.`;
    case 'target_unreachable':
      return $localize`:@@backup-manager-errTargetUnreachable:The target cannot be reached.`;
    case 'target_login_failed':
      return $localize`:@@backup-manager-errTargetLogin:The target did not accept the login data.`;
    case 'target_host_key_mismatch':
      return $localize`:@@backup-manager-errTargetHostKey:The target identified itself with another host key than the stored one.`;
    case 'target_not_writable':
      return $localize`:@@backup-manager-errTargetNotWritable:The target cannot be written to.`;
    case 'target_certificate_invalid':
      return $localize`:@@backup-manager-errTargetCertificate:The certificate of the target is not valid.`;
    case 'set_missing':
      return $localize`:@@backup-manager-errSetMissing:The backup data was not found on the target.`;
    case 'wrong_password':
      return $localize`:@@backup-manager-errWrongPassword:The backup data on the target cannot be decrypted.`;
    case 'tools_missing':
      return $localize`:@@backup-manager-errToolsMissing:The backup tools are not installed on the server yet.`;
    case 'server_unreachable':
      return $localize`:@@backup-manager-errServerUnreachable:The server cannot be reached.`;
    case 'server_busy':
      return $localize`:@@backup-manager-errServerBusy:Another backup or restore is running on the server.`;
    case 'nothing_to_back_up':
      return $localize`:@@backup-manager-errNothing:Nothing of the selection exists on the server.`;
    case 'check_failed':
      return $localize`:@@backup-manager-errCheck:The check of the backup data on the target found errors. The next backup starts a new complete copy.`;
    case 'no_space':
      return $localize`:@@backup-manager-errNoSpace:There is not enough free space.`;
    case 'os_mismatch':
      return $localize`:@@backup-manager-errOsMismatch:The destination runs another operating system version than the backup.`;
    case 'project_exists':
      return $localize`:@@backup-manager-errProjectExists:A project or volume with this name already exists on the destination. Allow replacing it to continue.`;
    case 'docker_missing':
      return $localize`:@@backup-manager-errDockerMissing:Docker does not run on the server.`;
    case 'swarm_task_running':
      return $localize`:@@backup-manager-errSwarmTaskRunning:Running swarm tasks use this data. Scale their services to 0 and restore again.`;
    case 'swarm_member':
      return $localize`:@@backup-manager-errSwarmMember:The destination is a member of a Docker swarm. Remove it from the swarm and restore again.`;
    case 'volume_conflict':
      return $localize`:@@backup-manager-errVolumeConflict:The destination has another volume with the name of a locked swarm volume. Remove it and restore again.`;
    case 'volume_incomplete':
      return $localize`:@@backup-manager-errVolumeIncomplete:The files belong to a swarm volume that is missing or blocked on the destination. Restore the entire volume.`;
    case 'database_closed':
      return $localize`:@@backup-manager-errDatabaseClosed:A database could not be imported, and its earlier data could not be put back. It stays closed. Scale the service to 0 and restore its volume again.`;
    case 'restore_failed':
      return $localize`:@@backup-manager-errRestoreFailed:The restore did not complete. The log shows the details.`;
    case 'safety_backup_failed':
      return $localize`:@@backup-manager-errSafetyBackup:The backup before the restore failed. Nothing was changed.`;
    case 'interrupted':
      return $localize`:@@backup-manager-errInterrupted:The task was interrupted, for example by a restart of the server.`;
    case 'timeout':
      return $localize`:@@backup-manager-errTimeout:The task took too long and was stopped.`;
    default:
      return $localize`:@@backup-manager-errBackupFailed:The backup did not complete. The log shows the details.`;
  }
}

/** Message of an API error in the console language where the code is known. */
export function backupErrorMessage(error: unknown): string {
  const body = (error as { error?: { code?: string; message?: string | string[] } } | null)?.error;

  switch (body?.code) {
    case 'target_in_use':
      return $localize`:@@backup-manager-apiTargetInUse:Backup plans use this target. Choose another target for them first.`;
    case 'target_busy':
      return $localize`:@@backup-manager-apiTargetBusy:A backup or restore is using this target.`;
    case 'credentials_required':
      return $localize`:@@backup-manager-apiCredentialsRequired:Enter the login data again when the address of the target changes.`;
    case 'backup_running':
      return $localize`:@@backup-manager-apiBackupRunning:A backup is running. Wait for it or cancel it first.`;
    case 'backup_in_use':
      return $localize`:@@backup-manager-apiBackupInUse:A restore is using this backup.`;
    case 'restore_running':
      return $localize`:@@backup-manager-apiRestoreRunning:A restore to this service is already running.`;
    case 'restore_started':
      return $localize`:@@backup-manager-apiRestoreStarted:The restore has already started and cannot be canceled.`;
    case 'no_server':
      return $localize`:@@backup-manager-apiNoServer:None of your services with backups can reach the target. You can remove the entry only and delete the data on the target yourself.`;
    case 'system_folder':
      return $localize`:@@backup-manager-apiSystemFolder:System folders cannot be restored to their original place. Choose another folder.`;
    case 'folder_not_allowed':
      return $localize`:@@backup-manager-apiFolderNotAllowed:This folder is not allowed. Choose another one.`;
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

  return body?.message || $localize`:@@backup-manager-genericError:The request failed. Please try again.`;
}
