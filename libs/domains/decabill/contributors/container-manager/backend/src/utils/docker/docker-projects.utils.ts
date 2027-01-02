import type {
  ContainerManagerComposeProjectDto,
  ContainerManagerContainerDto,
  ContainerManagerNetworkDto,
  ContainerManagerVolumeDto,
} from '../../dto/container-manager.dto';
import { record } from '../json.utils';

import { labelsOf, str } from './docker-output.utils';

const COMPOSE_WORKING_DIR_LABEL = 'com.docker.compose.project.working_dir';
const COMPOSE_CONFIG_FILES_LABEL = 'com.docker.compose.project.config_files';

/** Compose projects aggregated from the compose labels of containers, volumes and networks. */
export function buildComposeProjects(
  containers: ContainerManagerContainerDto[],
  volumes: ContainerManagerVolumeDto[],
  networks: ContainerManagerNetworkDto[],
  inspected: Array<Record<string, unknown>>,
): ContainerManagerComposeProjectDto[] {
  const labelsById = new Map(
    inspected.map((entry) => [str(entry['Id']) ?? '', labelsOf(record(entry['Config'])['Labels'])] as const),
  );
  const projects = new Map<string, ContainerManagerComposeProjectDto>();
  const project = (name: string): ContainerManagerComposeProjectDto => {
    let entry = projects.get(name);

    if (!entry) {
      entry = {
        name,
        workingDir: null,
        configFiles: [],
        services: [],
        containerIds: [],
        runningCount: 0,
        volumeNames: [],
        networkIds: [],
        owner: null,
      };
      projects.set(name, entry);
    }

    return entry;
  };

  for (const container of containers) {
    if (!container.composeProject) continue;

    const entry = project(container.composeProject);
    const labels = labelsById.get(container.id) ?? {};

    entry.containerIds.push(container.id);
    entry.runningCount += container.state === 'running' ? 1 : 0;
    entry.workingDir ??= labels[COMPOSE_WORKING_DIR_LABEL] ?? null;
    entry.owner ??= container.owner ?? null;

    if (container.composeService && !entry.services.includes(container.composeService)) {
      entry.services.push(container.composeService);
    }

    for (const file of (labels[COMPOSE_CONFIG_FILES_LABEL] ?? '').split(',')) {
      if (file.trim() && !entry.configFiles.includes(file.trim())) entry.configFiles.push(file.trim());
    }
  }

  for (const volume of volumes) {
    if (!volume.composeProject) continue;

    const entry = project(volume.composeProject);

    entry.volumeNames.push(volume.name);
    entry.owner ??= volume.owner;
  }

  for (const network of networks) {
    if (!network.composeProject) continue;

    const entry = project(network.composeProject);

    entry.networkIds.push(network.id);
    entry.owner ??= network.owner;
  }

  return [...projects.values()]
    .map((entry) => ({ ...entry, services: entry.services.sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
