import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  CONTAINER_MANAGER_RESOURCES_COMMAND,
  DOCKER_NOT_RUNNING_EXIT_CODE,
} from '../../constants/docker-resources.constants';
import { DOCKER_NOT_INSTALLED_CODE, DOCKER_NOT_RUNNING_CODE } from '../../constants/docker-setup.constants';
import type { ContainerManagerResourcesResponseDto } from '../../dto/container-manager.dto';
import { ContainerComposeProjectsRepository } from '../../repositories/container-compose-projects.repository';
import { buildResourcesResponse } from '../../utils/docker/docker-resources.utils';
import { isDockerMissing } from '../../utils/docker/docker-setup.utils';

import { ContainerAccessService } from './container-access.service';
import { ContainerDockerService } from './container-docker.service';
import { ContainerFailuresService } from './container-failures.service';
import { ContainerHostService } from './container-host.service';
import { ContainerOwnersService } from './container-owners.service';

/** Everything Docker has on a server. */
@Injectable()
export class ContainerResourcesService {
  constructor(
    private readonly access: ContainerAccessService,
    private readonly host: ContainerHostService,
    private readonly owners: ContainerOwnersService,
    private readonly failures: ContainerFailuresService,
    private readonly docker: ContainerDockerService,
    private readonly composeProjects: ContainerComposeProjectsRepository,
  ) {}

  /** Every Docker resource of the host (compose projects, containers with usage, images, volumes, networks). */
  async listResources(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerResourcesResponseDto> {
    const { item } = await this.access.assertContainerManagerAccessWithOwner(subscriptionId, itemId, options);

    await this.host.assertReachable(item);

    try {
      const result = await this.host.runOnHost(item, CONTAINER_MANAGER_RESOURCES_COMMAND);

      if (isDockerMissing(result)) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: DOCKER_NOT_INSTALLED_CODE,
          message: 'Docker is not installed on this host',
          installing: this.docker.isInstalling(item.id) ?? false,
        });
      }

      if (result.code === DOCKER_NOT_RUNNING_EXIT_CODE) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: DOCKER_NOT_RUNNING_CODE,
          message: 'Docker is installed but not running on this host',
        });
      }

      if (result.code !== 0) {
        throw new Error(`Docker command failed: exit ${result.code}`);
      }

      const response = buildResourcesResponse(
        result.stdout ?? '',
        new Date().toISOString(),
        (module) => this.owners.ownerOf(module).label,
      );
      // Stored owners cover projects whose resources lost their labels (e.g. nothing running yet).
      const owned = (await this.composeProjects.listOwnedByItem(itemId)) ?? [];

      for (const stored of owned) {
        const project = response.composeProjects.find((entry) => entry.name === stored.name);

        if (project && !project.owner && stored.ownerModule) project.owner = this.owners.ownerOf(stored.ownerModule);
      }

      await this.owners.markLeftOver(itemId, response.composeProjects, result.stdout ?? '', owned);

      return response;
    } catch (error: unknown) {
      if (error instanceof BadRequestException || error instanceof ConflictException) {
        throw error;
      }

      await this.failures.publishCollectionFailed(subscriptionId, itemId, error);
      throw new BadRequestException('Unable to collect Docker resources');
    }
  }
}
