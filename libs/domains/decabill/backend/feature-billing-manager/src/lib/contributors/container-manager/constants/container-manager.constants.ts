/** Catalog addon key and module key of the first-party Container Manager add-on. */
export const CONTAINER_MANAGER_ADDON_KEY = 'container-manager';
export const CONTAINER_MANAGER_MODULE_KEY = 'container-manager';

/** Docker container IDs from `docker ps` are hex (short or full). */
export const DOCKER_CONTAINER_ID_PATTERN = /^[a-f0-9]{6,64}$/i;

/** Persisted stats-history window per `(item_id, container_id)`. */
export const CONTAINER_MANAGER_HISTORY_MAX_POINTS = 60;

/** Image ids from `docker image ls --no-trunc` (`sha256:<hex>`), also short hex. */
export const DOCKER_IMAGE_ID_PATTERN = /^(sha256:)?[a-f0-9]{12,64}$/i;

/** Docker network ids are hex; overlay networks of a swarm have base 36 ids. */
export const DOCKER_NETWORK_ID_PATTERN = /^([a-f0-9]{12,64}|[a-z0-9]{20,30})$/i;

/** Docker volume names (`[a-zA-Z0-9][a-zA-Z0-9_.-]+`). */
export const DOCKER_VOLUME_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,254}$/;

/**
 * Ownership labels: another add-on (e.g. the Application Store) stamps them on the services, volumes and networks of
 * the compose projects it manages. The Container Manager lists such resources read-only and refuses changes to them
 * (enforced on the host, so a label set by the owner is checked even for resources Decabill has no row for).
 */
export const CONTAINER_OWNER_LABEL = 'io.decabill.owner';
export const CONTAINER_OWNER_REF_LABEL = 'io.decabill.owner-ref';
/** Owner module keys (labels and `owner_module`). */
export const CONTAINER_OWNER_MODULE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
/** Owner references (e.g. an installation id). */
export const CONTAINER_OWNER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
/** Exit code of a host-side ownership refusal (the resource carries an owner label). */
export const CONTAINER_OWNED_EXIT_CODE = 42;
/** What has the name on the server does not belong to the add-on that asks for it. */
export const CONTAINER_FOREIGN_EXIT_CODE = 48;
/** Exit code of a refused change to a container that belongs to a swarm service. */
export const CONTAINER_TASK_EXIT_CODE = 44;
export const CONTAINER_MANAGER_SWARM_TASK_CODE = 'CONTAINER_MANAGER_SWARM_TASK';
/** Exit code of a refused limit change to a container of a compose project. */
export const CONTAINER_COMPOSE_EXIT_CODE = 45;
export const CONTAINER_MANAGER_COMPOSE_CONTAINER_CODE = 'CONTAINER_MANAGER_COMPOSE_CONTAINER';
/** API error codes of compose files that are not read: larger than allowed, too much work, or no worker is free. */
export const CONTAINER_COMPOSE_TOO_LARGE_CODE = 'CONTAINER_COMPOSE_TOO_LARGE';
export const CONTAINER_COMPOSE_TOO_COMPLEX_CODE = 'CONTAINER_COMPOSE_TOO_COMPLEX';
export const CONTAINER_COMPOSE_BUSY_CODE = 'CONTAINER_COMPOSE_BUSY';
/** API error code of a refused change to a resource another add-on manages. */
export const CONTAINER_MANAGER_OWNED_BY_MODULE_CODE = 'CONTAINER_MANAGER_OWNED_BY_MODULE';
/** Informational origin of a project created from a template (`<module>:<app>@<version>`). */
export const CONTAINER_COMPOSE_ORIGIN_PATTERN = /^[a-z][a-z0-9-]{0,63}:[a-z0-9][a-z0-9._-]{0,62}@[0-9A-Za-z.+-]{1,64}$/;
