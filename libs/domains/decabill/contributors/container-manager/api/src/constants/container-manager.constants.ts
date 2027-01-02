export const CONTAINER_MANAGER_MODULE_KEY = 'container-manager';
/** Page with the swarms in the console, to which other add-ons can add tabs. */
export const CONTAINER_SWARMS_PAGE_ID = 'swarms';

/** Overlay network that every stack of a swarm may join. */
export const SWARM_DEFAULT_NETWORK = 'swarm-shared';
/** Volumes with local data the services of a swarm use, which is also the most one stack can have. */
export const MAX_SWARM_STACK_VOLUMES = 200;
/** Code of a 409 answer: the customer has to decide something about a volume first. */
export const SWARM_VOLUME_QUESTION_CODE = 'CONTAINER_SWARM_VOLUME_QUESTION';
