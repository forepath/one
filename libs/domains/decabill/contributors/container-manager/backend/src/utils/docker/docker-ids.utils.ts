import { BadRequestException } from '@nestjs/common';

import {
  DOCKER_CONTAINER_ID_PATTERN,
  DOCKER_IMAGE_ID_PATTERN,
  DOCKER_NETWORK_ID_PATTERN,
  DOCKER_VOLUME_NAME_PATTERN,
} from '../../constants/container-manager.constants';

/** Same as {@link assertSafeDockerContainerId}, one fixed pattern per type (the id ends up in a shell command). */
export function assertSafeDockerResourceId(resourceType: 'image' | 'volume' | 'network', resourceId: string): string {
  const trimmed = resourceId.trim();

  if (resourceType === 'image' && DOCKER_IMAGE_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  if (resourceType === 'volume' && DOCKER_VOLUME_NAME_PATTERN.test(trimmed)) {
    return trimmed;
  }

  if (resourceType === 'network' && DOCKER_NETWORK_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  throw new BadRequestException(`Invalid ${resourceType} id`);
}

export function assertSafeDockerContainerId(containerId: string): string {
  const trimmed = containerId.trim();

  if (!DOCKER_CONTAINER_ID_PATTERN.test(trimmed)) {
    throw new BadRequestException('Invalid container id');
  }

  return trimmed;
}
