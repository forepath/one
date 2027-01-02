import { backupExitCode } from '../utils/backup-exit-codes.utils';

/** Name of a volume or stack as Compose writes it. */
export const VOLUME_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/**
 * Labels that say who a volume belongs to. Only these go into a backup and back onto a volume that a restore creates.
 * The fingerprint of Compose (`com.docker.compose.config-hash`) is left out on purpose: when it does not match, Compose
 * offers to delete the volume and to create it again.
 */
export const BACKUP_VOLUME_LABELS: Readonly<Record<string, RegExp>> = {
  'com.docker.compose.project': /^[a-z0-9][a-z0-9_-]{0,127}$/,
  'com.docker.compose.volume': VOLUME_KEY,
  'com.docker.stack.namespace': VOLUME_KEY,
  'io.decabill.owner': /^[a-z][a-z0-9-]{0,63}$/,
  'io.decabill.owner-ref': /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/,
};

/** Id of a volume of a swarm service that the Containers add-on locks to its node: `<dir>/<id>/data` and its state. */
export const LOCKED_VOLUME_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

/** Reason in `<dir>/<id>/blocked` while a restore writes: the guard on the node must neither arm nor clear it. */
export const RESTORING_REASON = 'restoring';

/** Exit when a volume cannot be locked because it is in use. */
export const VOLUME_IN_USE_EXIT = backupExitCode('swarm_task_running');
