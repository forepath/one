/** Folder on the host with one folder per environment. Every environment can read the others (workspace context). */
export const AGENTS_HOST_FOLDER = '/opt/agents';
export const WORKSPACE_CONTEXT_FOLDER = '/opt/workspace';
/** For assistants that name no folder of their own. */
export const DEFAULT_WORKSPACE_FOLDER = '/app';
export const GENERATED_PASSWORD_LENGTH = 16;
/** User and group in the container. */
export const CONTAINER_USER = 'agenstra';
/** Images of containers that earlier releases started next to an environment. */
export const LEGACY_SIDECAR_IMAGES = ['agenstra-manager-vnc', 'agenstra-manager-ssh'];
/** For a certificate of the company, in the home folder of the container. */
export const NETWORK_CERTIFICATE_PATH = '.agenstra/extra-ca.pem';
