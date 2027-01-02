/** Base directory of projects created from the Container Manager (`/opt/compose/<name>`). */
export const COMPOSE_BASE_DIRECTORY = '/opt/compose';

/** Compose project names as Docker accepts them (lower case, digits, `_`, `-`). */
export const COMPOSE_PROJECT_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export const ENV_FILE_MAX_BYTES = 64 * 1024;

/** Exit code of the deploy script when `docker compose config` rejects the files (nothing was applied). */
export const COMPOSE_INVALID_EXIT_CODE = 3;

export const COMPOSE_READ_TIMEOUT_MS = 60_000;

/** Pulls and image downloads can take a while. */
export const COMPOSE_DEPLOY_TIMEOUT_MS = 10 * 60_000;
