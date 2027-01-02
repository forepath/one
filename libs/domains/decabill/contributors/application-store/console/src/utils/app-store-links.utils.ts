import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import { recordTabLink } from '@forepath/decabill/frontend/util-contributor-host';

/** A tab on the page of a swarm, which belongs to the Containers add-on. */
export const swarmTabLink = (swarmId: string, tab: string, adminMode: boolean): ReturnType<typeof recordTabLink> =>
  recordTabLink(adminMode ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID, swarmId, tab);
