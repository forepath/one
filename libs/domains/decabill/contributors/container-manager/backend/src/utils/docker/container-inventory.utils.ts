import type { ContainerInventory } from '@decabill/container-manager-api';

import type {
  ContainerManagerContainerDto,
  ContainerManagerResourcesResponseDto,
} from '../../dto/container-manager.dto';

/** Names of what is on a server. */
export function toInventory(resources: ContainerManagerResourcesResponseDto): ContainerInventory {
  return {
    projects: resources.composeProjects.map((project) => ({
      name: project.name,
      owner: project.owner?.module ?? null,
      running: project.runningCount > 0,
    })),
    volumes: resources.volumes.map((volume) => ({ name: volume.name, inUse: volume.containerIds.length > 0 })),
    swarmServices: swarmServicesOf(resources.containers),
  };
}

function swarmServicesOf(containers: readonly ContainerManagerContainerDto[]): ContainerInventory['swarmServices'] {
  const services = new Map<string, ContainerInventory['swarmServices'][number]>();

  for (const { swarm, state } of containers) {
    if (!swarm) continue;

    const running = state === 'running' || (services.get(swarm.service)?.running ?? false);

    services.set(swarm.service, { name: swarm.service, stack: swarm.stack, running });
  }

  return [...services.values()].sort((a, b) => a.name.localeCompare(b.name));
}
