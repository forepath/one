import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';

import type { ContainerManagerResourceType } from '../types/container-manager.types';

/** Tab on the page of a service. */
export const CONTAINER_MANAGER_TAB_ID = CONTAINER_MANAGER_MODULE_KEY;
/** Name of the part of the store. */
export const CONTAINER_MANAGER_FEATURE_KEY = 'containerManager';
/** Tells the pages that they are in the administration. */
export const CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY = 'containerSwarmsAdmin';
/** How long an editor waits for the draft of another add-on. */
export const DRAFT_VALID_MS = 5 * 60_000;
/** How often the swarm of the server is looked up while the tab is open. */
export const SWARM_POLL_MS = 15_000;
/** How long the check mark of a copied name stays. */
export const COPIED_MS = 2000;
export const STATS_CHART_HEIGHT = 280;
/** Order of the groups in the list. */
export const RESOURCE_TYPES: readonly ContainerManagerResourceType[] = [
  'compose',
  'container',
  'image',
  'volume',
  'network',
];
export const COMPOSE_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/;
/** Starting point of a new compose project. */
export const NEW_COMPOSE_TEMPLATE = `services:
  web:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "8080:80"
`;
