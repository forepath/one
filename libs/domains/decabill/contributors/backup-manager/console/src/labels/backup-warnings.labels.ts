/** Notes of a backup or restore (`code:detail`). */
export function backupWarningText(warning: string): string {
  const [code, ...rest] = warning.split(':');
  const detail = rest.join(':');

  switch (code) {
    case 'volume_missing':
      return $localize`:@@backup-manager-warnVolumeMissing:Volume not found: ${detail}:name:`;
    case 'project_missing':
      return $localize`:@@backup-manager-warnProjectMissing:Project not found: ${detail}:name:`;
    case 'path_missing':
      return $localize`:@@backup-manager-warnPathMissing:Folder not found: ${detail}:name:`;
    case 'path_through_link':
      return $localize`:@@backup-manager-warnPathThroughLink:Not part of this backup, because a link in a folder that containers can write to leads there. Choose the folder it leads to if you need it: ${detail}:name:`;
    case 'path_no_answer':
      return $localize`:@@backup-manager-warnPathNoAnswer:Left out, because the network drive does not answer: ${detail}:name:`;
    case 'project_stopped':
      return $localize`:@@backup-manager-warnProjectStopped:The project ${detail}:name: is stopped, because its files were restored only partly. Restore it again, or start it in Containers as it is.`;
    case 'dump_failed':
      return $localize`:@@backup-manager-warnDumpFailed:The databases of ${detail}:name: could not be exported. Their files are part of the backup.`;
    case 'files_unreadable':
      return $localize`:@@backup-manager-warnFilesUnreadable:Files that could not be read: ${detail}:count:`;
    case 'container_not_started':
      return $localize`:@@backup-manager-warnContainerNotStarted:Container did not start again: ${detail}:name:`;
    case 'container_not_stopped':
      return $localize`:@@backup-manager-warnContainerNotStopped:Container could not be stopped: ${detail}:name:`;
    case 'project_not_started':
      return $localize`:@@backup-manager-warnProjectNotStarted:Project did not start: ${detail}:name:`;
    case 'import_failed':
      return $localize`:@@backup-manager-warnImportFailed:The database export of ${detail}:name: could not be imported. The copied database files were kept.`;
    case 'files_not_restored':
      return $localize`:@@backup-manager-warnFilesNotRestored:Files that could not be restored: ${detail}:count:`;
    case 'mounts_not_restored':
      return $localize`:@@backup-manager-warnMountsNotRestored:Files of attached disks were left out. Restore this folder separately: ${detail}:name:`;
    case 'docker_not_running':
      return $localize`:@@backup-manager-warnDockerNotRunning:Docker did not start after the restart.`;
    case 'swarm_task_not_stopped':
      return $localize`:@@backup-manager-warnSwarmNotStopped:Swarm service ${detail}:name:: its tasks were not stopped and were copied while running.`;
    case 'swarm_task_running':
      return $localize`:@@backup-manager-warnSwarmRunning:Swarm service that uses this data: ${detail}:name:`;
    case 'swarm_service_not_running':
      return $localize`:@@backup-manager-warnSwarmNoTask:The database export of the swarm service ${detail}:name: was not imported, because none of its tasks runs on this server. It is in /var/lib/decabill/backup-manager/exports.`;
    case 'swarm_import_failed':
      return $localize`:@@backup-manager-warnSwarmImport:The database export of the swarm service ${detail}:name: was not imported. The database holds its earlier data. The export and, if the import had begun, a copy of the earlier data are in /var/lib/decabill/backup-manager/exports.`;
    case 'swarm_import_host_network':
      return $localize`:@@backup-manager-warnSwarmHostNetwork:The database export of the swarm service ${detail}:name: was not imported, because the service uses the network of the server and other connections cannot be kept out. The export is in /var/lib/decabill/backup-manager/exports.`;
    case 'swarm_import_health_check':
      return $localize`:@@backup-manager-warnSwarmHealthCheck:The database export of the swarm service ${detail}:name: was not imported, because its health check logs in to the database, which is closed meanwhile: the swarm would replace the container. The database holds its earlier data. To use the backup, scale the service to 0 and restore its volume. The export is in /var/lib/decabill/backup-manager/exports.`;
    case 'swarm_import_no_space':
      return $localize`:@@backup-manager-warnSwarmNoSpace:The database export of the swarm service ${detail}:name: was not imported, because the server has too little disk space for a copy of the earlier data. The database holds its earlier data. Free up space and restore again. The export is in /var/lib/decabill/backup-manager/exports.`;
    case 'swarm_password_changed':
      return $localize`:@@backup-manager-warnSwarmPassword:The database export of the swarm service ${detail}:name: was imported. The passwords in the database are now those of the backup, and the one in the settings of the service no longer works. Change one of them so that they match.`;
    case 'restore_login_left':
      return $localize`:@@backup-manager-warnLoginLeft:The temporary database login of a restore could not be removed: ${detail}:name:. Remove the user decabill_restore from the database.`;
    case 'swarm_database_closed':
      return $localize`:@@backup-manager-warnSwarmDatabaseClosed:The database of the swarm service ${detail}:name: stays closed: neither the export nor its earlier data could be imported. Scale the service to 0 and restore its volume again. Both exports are in /var/lib/decabill/backup-manager/exports.`;
    case 'volume_empty':
      return $localize`:@@backup-manager-warnVolumeEmpty:Volume ${detail}:name: was used, but its folder is empty now. It is not part of this backup; restore it from an earlier one.`;
    case 'volume_blocked':
      return $localize`:@@backup-manager-warnVolumeBlocked:Volume ${detail}:name: is blocked on this server, for example because its data is outdated. It was copied as it is.`;
    case 'volume_not_mounted':
      return $localize`:@@backup-manager-warnVolumeNotMounted:Volume ${detail}:name: is on a disk that is only attached while a container uses it. It is not part of this backup.`;
    case 'volume_not_restored':
      return $localize`:@@backup-manager-warnVolumeNotRestored:Volume ${detail}:name: could not be restored and stays blocked. Restore it on its own.`;
    case 'pause_timeout':
      return $localize`:@@backup-manager-warnPauseTimeout:The copy is not consistent: it was not complete after ${detail}:seconds: s, and the containers had to go on. Allow a longer pause.`;
    case 'pause_interrupted':
      return $localize`:@@backup-manager-warnPauseInterrupted:The copy is not consistent: ${detail}:name: did not stay paused, for example because it was updated or replaced.`;
    case 'pause_no_space':
      return $localize`:@@backup-manager-warnPauseNoSpace:The copy is not consistent: the containers were not paused, because ${detail}:size: MiB of free disk space are missing for a second copy of the data.`;
    case 'pause_not_covered':
      return $localize`:@@backup-manager-warnPauseNotCovered:The copy is not consistent for this folder; it was read while containers could write to it: ${detail}:name:`;
    case 'pause_failed':
      return $localize`:@@backup-manager-warnPauseFailed:The copy is not consistent: pausing the containers or copying their data did not work. The log shows the details.`;
    default:
      return warning;
  }
}
