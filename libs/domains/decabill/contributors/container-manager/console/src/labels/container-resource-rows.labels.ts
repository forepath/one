import { formatBytes, formatPercent } from '@forepath/decabill/frontend/ui-server-resources';

import type { ResourceRow, ResourceRows, SwarmRow } from '../types/container-manager-tab.types';
import type {
  ContainerManagerComposeProject,
  ContainerManagerContainer,
  ContainerManagerImage,
  ContainerManagerNetwork,
  ContainerManagerResourcesResponse,
  ContainerManagerVolume,
} from '../types/container-manager.types';
import type { ServiceSwarm } from '../types/container-swarms.types';
import { shortImageId } from '../utils/container-resources.utils';

import { containerState, networkReach } from './container-resources.labels';
import { nodeState, roleLabels } from './container-swarms.labels';

/** Row of the swarm. `null`: the server neither is in one nor can be. */
export function swarmRow(
  overview: ServiceSwarm | null,
  found: ContainerManagerResourcesResponse['swarm'],
): SwarmRow | null {
  if (!overview) return null;

  if (overview.swarm && overview.node) {
    return { title: overview.swarm.name, meta: roleLabels()[overview.node.role], state: nodeState(overview.node) };
  }

  if (found === 'foreign') {
    return {
      title: $localize`:@@container-manager-swarm-foreignRow:Set up outside of the console`,
      meta: '',
      state: null,
    };
  }

  return overview.available
    ? { title: $localize`:@@container-manager-swarm-noneRow:Not in a swarm`, meta: '', state: null }
    : null;
}

/** A row for everything Docker knows on the server. */
export function resourceRows(resources: ContainerManagerResourcesResponse): ResourceRows {
  return {
    compose: resources.composeProjects.map((project) => composeRow(project)),
    container: resources.containers.map((container) => containerRow(container)),
    image: resources.images.map((image) => imageRow(image)),
    volume: resources.volumes.map((volume) => volumeRow(volume)),
    network: resources.networks.map((network) => networkRow(network)),
  };
}

function composeRow(project: ContainerManagerComposeProject): ResourceRow {
  const allRunning = project.containerIds.length > 0 && project.runningCount === project.containerIds.length;

  return {
    ref: { type: 'compose', id: project.name },
    title: project.name,
    meta: project.services.join(', '),
    aside: null,
    count: `${project.runningCount} / ${project.containerIds.length}`,
    state: {
      ...containerState({ state: allRunning ? 'running' : 'exited', status: '' }),
      tone: allRunning ? 'success' : project.runningCount > 0 ? 'warning' : 'danger',
    },
    haystack: [project.name, ...project.services, project.workingDir ?? ''].join(' ').toLowerCase(),
  };
}

function containerRow(container: ContainerManagerContainer): ResourceRow {
  return {
    ref: { type: 'container', id: container.id },
    title: container.name,
    meta: container.swarm ? container.swarm.service : container.image,
    aside: container.stats ? formatPercent(container.stats.cpuPercent) : null,
    state: containerState(container),
    haystack: [
      container.name,
      container.image,
      container.status,
      container.composeProject ?? '',
      container.swarm?.service ?? '',
      container.id,
    ]
      .join(' ')
      .toLowerCase(),
  };
}

function imageRow(image: ContainerManagerImage): ResourceRow {
  return {
    ref: { type: 'image', id: image.id },
    title: image.tags[0] ?? shortImageId(image.id),
    meta: image.tags.length > 1 ? image.tags.slice(1).join(', ') : shortImageId(image.id),
    aside: formatBytes(image.sizeBytes),
    state: null,
    haystack: [...image.tags, image.id].join(' ').toLowerCase(),
  };
}

function volumeRow(volume: ContainerManagerVolume): ResourceRow {
  return {
    ref: { type: 'volume', id: volume.name },
    title: volume.name,
    meta: volume.composeProject ?? volume.driver,
    aside: null,
    state: null,
    haystack: [volume.name, volume.driver, volume.composeProject ?? ''].join(' ').toLowerCase(),
  };
}

function networkRow(network: ContainerManagerNetwork): ResourceRow {
  return {
    ref: { type: 'network', id: network.id },
    title: network.name,
    meta: [network.driver, ...network.subnets].join(' '),
    aside: null,
    state: networkReach(network),
    haystack: [network.name, network.driver, ...network.subnets, network.composeProject ?? '', network.id]
      .join(' ')
      .toLowerCase(),
  };
}
