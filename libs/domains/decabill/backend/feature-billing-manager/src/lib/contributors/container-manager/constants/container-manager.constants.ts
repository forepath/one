/** Catalog addon key and module key of the first-party Container Manager add-on. */
export const CONTAINER_MANAGER_ADDON_KEY = 'container-manager';
export const CONTAINER_MANAGER_MODULE_KEY = 'container-manager';

/** Docker container IDs from `docker ps` are hex (short or full). */
export const DOCKER_CONTAINER_ID_PATTERN = /^[a-f0-9]{6,64}$/i;

/** Persisted stats-history window per `(item_id, container_id)`. */
export const CONTAINER_MANAGER_HISTORY_MAX_POINTS = 60;

/** Image ids from `docker image ls --no-trunc` (`sha256:<hex>`), also short hex. */
export const DOCKER_IMAGE_ID_PATTERN = /^(sha256:)?[a-f0-9]{12,64}$/i;

/** Docker network ids are hex. */
export const DOCKER_NETWORK_ID_PATTERN = /^[a-f0-9]{12,64}$/i;

/** Docker volume names (`[a-zA-Z0-9][a-zA-Z0-9_.-]+`). */
export const DOCKER_VOLUME_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,254}$/;
