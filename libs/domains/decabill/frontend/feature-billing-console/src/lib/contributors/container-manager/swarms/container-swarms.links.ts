import { contributorPageLink } from '../../contributor-ui.registry';
import { CONTAINER_SWARMS_PAGE_ID } from '../container-manager.constants';

/** Page of a swarm, opened on one of its tabs. */
export function swarmTabLink(
  swarmId: string,
  tab: string,
  adminMode: boolean,
): { commands: string[]; queryParams: { tab: string } } {
  return {
    commands: [...contributorPageLink(adminMode ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID), swarmId],
    queryParams: { tab },
  };
}
