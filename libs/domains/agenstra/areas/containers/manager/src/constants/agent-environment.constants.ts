/**
 * Mounted agent environment contract shared by the agent manager and the worker image.
 *
 * Images that carry {@link AGENT_ENVIRONMENT_IMAGE_LABEL} read {@link AGENT_ENVIRONMENT_FILE_PATH} in their
 * entrypoint (NUL-separated `KEY=VALUE` entries) and export every entry before starting any process.
 * The file lives on a per-container named volume so it survives restarts without being part of `Config.Env`.
 */
export const AGENT_ENVIRONMENT_IMAGE_LABEL = 'io.agenstra.environment-mount';
export const AGENT_ENVIRONMENT_IMAGE_LABEL_VERSION = '1';
export const AGENT_ENVIRONMENT_VOLUME_LABEL = 'io.agenstra.environment-volume';
export const AGENT_ENVIRONMENT_VOLUME_PREFIX = 'agenstra-env-';
export const AGENT_ENVIRONMENT_MOUNT_TARGET = '/etc/agenstra/environment';
export const AGENT_ENVIRONMENT_FILE_NAME = 'environment';
export const AGENT_ENVIRONMENT_FILE_PATH = `${AGENT_ENVIRONMENT_MOUNT_TARGET}/${AGENT_ENVIRONMENT_FILE_NAME}`;
/** Upper bound for the environment file (Linux caps argv + envp of a single exec at a few MiB anyway). */
export const AGENT_ENVIRONMENT_FILE_MAX_BYTES = 4 * 1024 * 1024;
