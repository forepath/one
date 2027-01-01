/**
 * Local data of swarm services. Every volume is a directory on one server; the paths, file names and labels are also
 * read by the Backups add-on (label {@link SWARM_VOLUME_DIR_LABEL}, folder `data`, files `count` and `meta.json`). A
 * restore may write `restored` with two numbers, `<time of the restore> <time of the backup>` (seconds since 1970); it
 * is only shown.
 */
export const SWARM_VOLUMES_DIR = '/var/lib/decabill/volumes';
export const SWARM_VOLUME_ID_LABEL = 'io.decabill.volume.id';
export const SWARM_VOLUME_DIR_LABEL = 'io.decabill.volume.dir';
/** Node label that pins a volume to a server: `io.decabill.volume.<id>=1`, set by Decabill only. */
export const SWARM_VOLUME_NODE_LABEL_PREFIX = 'io.decabill.volume.';

export const SWARM_VOLUME_GUARD_UNIT = 'decabill-swarm-volumes.service';
export const SWARM_VOLUME_GUARD_FILE = '/usr/local/lib/decabill/swarm-volumes.sh';

/**
 * `volume`: managed directory. `bind`: a path of the customer. `device`: a named volume that points at a path of the
 * customer. `plugin`: a volume driver Decabill does not know (pinned, but without the lock on the server).
 */
export const SWARM_VOLUME_KINDS = ['volume', 'bind', 'device', 'plugin'] as const;
export type SwarmVolumeKind = (typeof SWARM_VOLUME_KINDS)[number];

/**
 * `planned`: nothing on a server yet. `question`: the customer has to decide (see the reason). `copying`: data is
 * being taken over. `moving`: changes its server. `waiting`: its server is not there. `missing`: used data is gone.
 * `outdated`: older than what was seen before.
 */
export const SWARM_VOLUME_STATES = [
  'planned',
  'question',
  'copying',
  'moving',
  'ready',
  'waiting',
  'missing',
  'outdated',
  'failed',
] as const;
export type SwarmVolumeState = (typeof SWARM_VOLUME_STATES)[number];

/** Why a volume waits, asks or failed (localized by the console). */
export const SWARM_VOLUME_REASONS = [
  'found_data',
  'server_unchecked',
  /** Not looked for yet at its place: nothing to decide. */
  'searching',
  'kept_data',
  'new_image_volume',
  'per_server',
  'server_down',
  'server_drained',
  'server_left',
  'folder_missing',
  'folder_empty',
  'older_data',
  'name_taken',
  'path_missing',
  'guard_missing',
  'copy_failed',
  'copy_in_use',
  'no_space',
  'still_in_use',
  'restoring',
  'deleting',
] as const;
export type SwarmVolumeReason = (typeof SWARM_VOLUME_REASONS)[number];

/** `deleting`: a large folder; its data is out of reach already and goes in the background. */
export const SWARM_VOLUME_COPY_STATES = ['creating', 'ready', 'missing', 'outdated', 'retired', 'deleting'] as const;
export type SwarmVolumeCopyState = (typeof SWARM_VOLUME_COPY_STATES)[number];

/** Grace period of services with local data when the file has none, and below which a value is worth a warning. */
export const SWARM_DATA_GRACE_PERIOD = '2m0s';
export const SWARM_SHORT_GRACE_SECONDS = 30;

export const MAX_SWARM_VOLUME_KEY_LENGTH = 300;
/** Volumes with local data the services of a swarm use, which is also the most one stack can have. */
export const MAX_SWARM_STACK_VOLUMES = 200;
/** With those that are kept although no service uses them any more. */
export const MAX_SWARM_VOLUMES = 1_000;
/** Volumes one image may declare. */
export const MAX_SWARM_IMAGE_VOLUMES = 50;

/** The request stops services with local data: repeat it with the `confirm` of the body, which stands for
 * exactly the `volumes` it lists. */
export const SWARM_LOCAL_DATA_CODE = 'CONTAINER_SWARM_LOCAL_DATA';
/** The answer belongs to another state than the one the volume is in now. The body lists the volume as `volumes`. */
export const SWARM_VOLUME_CHANGED_CODE = 'CONTAINER_SWARM_VOLUME_CHANGED';
/** A volume needs a decision before the stack can be saved. The body lists them as `volumes`. */
export const SWARM_VOLUME_QUESTION_CODE = 'CONTAINER_SWARM_VOLUME_QUESTION';
export const SWARM_VOLUME_REPLICAS_CODE = 'CONTAINER_SWARM_VOLUME_REPLICAS';
export const SWARM_VOLUME_PLACEMENT_CODE = 'CONTAINER_SWARM_VOLUME_PLACEMENT';
/** A used volume cannot simply get another server. */
export const SWARM_VOLUME_PINNED_CODE = 'CONTAINER_SWARM_VOLUME_PINNED';
export const SWARM_VOLUME_NOT_READY_CODE = 'CONTAINER_SWARM_VOLUME_NOT_READY';
export const SWARM_VOLUME_IN_USE_CODE = 'CONTAINER_SWARM_VOLUME_IN_USE';
export const SWARM_VOLUME_SERVER_OFF_CODE = 'CONTAINER_SWARM_VOLUME_SERVER_OFF';
export const SWARM_VOLUME_NOT_RESTORED_CODE = 'CONTAINER_SWARM_VOLUME_NOT_RESTORED';
/** Shows when the data of a move was restored and how old the backup is: repeat it with the `confirm` of the body. */
export const SWARM_VOLUME_RESTORED_CODE = 'CONTAINER_SWARM_VOLUME_RESTORED';
export const SWARM_VOLUME_OLDER_CODE = 'CONTAINER_SWARM_VOLUME_OLDER';
/** What a deletion would delete, to be confirmed. */
export const SWARM_VOLUME_DELETE_CODE = 'CONTAINER_SWARM_VOLUME_DELETE';
/** Nothing was reported as deleted; the reason says why. */
export const SWARM_VOLUME_NOT_DELETED_CODE = 'CONTAINER_SWARM_VOLUME_NOT_DELETED';

export type SwarmVolumeKeptReason =
  | 'in_use'
  | 'restoring'
  /** A backup or a restore runs on the server. */
  | 'backup'
  | 'changing'
  /** In the background; goes on when its server answers again. */
  | 'deleting'
  | 'unreachable'
  /** The connection ended while the server was deleting. */
  | 'unconfirmed'
  /** The service of the server is suspended. */
  | 'suspended'
  /** The data in use is not ready, so the old copy may be all that is left. */
  | 'last_copy'
  /** A link, or something mounted in the folder, leads outside of it. */
  | 'outside'
  /** Docker answers, but could not say what uses the data: nothing was deleted. */
  | 'unclear'
  /** Not deleted, but its folder was made again meanwhile: the data is in the folder that is named. */
  | 'set_aside'
  | 'failed';

export const SWARM_NOTICE_VOLUME_WAITING = 'container_manager.swarm_volume_waiting';
export const SWARM_NOTICE_VOLUME_MISSING = 'container_manager.swarm_volume_missing';
export const SWARM_NOTICE_VOLUME_OUTDATED = 'container_manager.swarm_volume_outdated';
