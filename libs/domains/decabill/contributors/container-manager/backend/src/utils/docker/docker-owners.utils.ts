import type { ContainerProjectOwner } from '@decabill/container-manager-api';

import {
  CONTAINER_OWNER_LABEL,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_LABEL,
} from '../../constants/container-manager.constants';
import { COMPOSE_PROJECT_LABEL } from '../../constants/docker-resources.constants';
import type { ContainerManagerOwnerDto } from '../../dto/container-manager.dto';
import type { ContainerOwnerLabelResolver } from '../../types/docker-resources.types';
import { parseProjectOwners } from '../compose/project-owner-scripts.utils';
import { record } from '../json.utils';

import { labelsOf, parseJsonArray, splitResourceSections } from './docker-output.utils';

/** Owner from the ownership label of a container, volume or network (null when absent or malformed). */
export function ownerFromLabels(
  labels: Record<string, string>,
  resolveLabel: ContainerOwnerLabelResolver = (module) => module,
): ContainerManagerOwnerDto | null {
  const module = labels[CONTAINER_OWNER_LABEL]?.trim() ?? '';

  return CONTAINER_OWNER_MODULE_PATTERN.test(module) ? { module, label: resolveLabel(module) } : null;
}

/** Owners of the containers of every compose project; projects with a container that belongs to nobody are left out. */
export function projectOwnersOf(raw: string): Map<string, ContainerProjectOwner[]> {
  const lines = new Map<string, string[]>();

  for (const entry of parseJsonArray(splitResourceSections(raw).inspect)) {
    const labels = labelsOf(record(entry['Config'])['Labels']);
    const project = labels[COMPOSE_PROJECT_LABEL];

    if (!project) continue;

    const line = `${labels[CONTAINER_OWNER_LABEL] ?? ''}/${labels[CONTAINER_OWNER_REF_LABEL] ?? ''}`;

    lines.set(project, [...(lines.get(project) ?? []), line]);
  }

  return new Map(
    [...lines].flatMap(([project, found]) => {
      const owners = parseProjectOwners(found);

      return owners ? [[project, owners] as const] : [];
    }),
  );
}
