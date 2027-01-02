import { ConflictException, Injectable } from '@nestjs/common';

import {
  CONTAINER_COMPOSE_EXIT_CODE,
  CONTAINER_MANAGER_COMPOSE_CONTAINER_CODE,
  CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
  CONTAINER_MANAGER_SWARM_TASK_CODE,
  CONTAINER_OWNED_EXIT_CODE,
  CONTAINER_TASK_EXIT_CODE,
} from '../../constants/container-manager.constants';
import type {
  ContainerManagerActionResponseDto,
  ContainerManagerContainerAction,
} from '../../dto/container-manager.dto';
import type { ContainerLimitsDto } from '../../dto/container-swarm.dto';
import {
  ownedGuardScript,
  parseOwnedRefusal,
  swarmTaskGuardScript,
} from '../../utils/compose/project-owner-scripts.utils';
import { checkedContainerLimits, containerLimitsScript } from '../../utils/docker/container-limits.utils';
import { assertSafeDockerContainerId, assertSafeDockerResourceId } from '../../utils/docker/docker-ids.utils';

import { ContainerAccessService } from './container-access.service';
import { ContainerDockerService } from './container-docker.service';
import { ContainerFailuresService } from './container-failures.service';
import { ContainerHostService } from './container-host.service';
import { ContainerOwnersService } from './container-owners.service';

/** Changes to single containers, images, volumes and networks, and the setup of Docker. */
@Injectable()
export class ContainerActionsService {
  constructor(
    private readonly access: ContainerAccessService,
    private readonly host: ContainerHostService,
    private readonly owners: ContainerOwnersService,
    private readonly failures: ContainerFailuresService,
    private readonly docker: ContainerDockerService,
  ) {}

  /** Starts, stops or restarts one container. */
  async runContainerAction(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    action: ContainerManagerContainerAction,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<ContainerManagerActionResponseDto> {
    const safeId = assertSafeDockerContainerId(containerId);

    return await this.runAction(subscriptionId, itemId, options, {
      action,
      resourceType: 'container',
      resourceId: safeId,
      command: [
        ownedGuardScript({ kind: 'container', id: safeId }),
        swarmTaskGuardScript(safeId),
        `docker ${action} ${safeId}`,
      ].join('\n'),
    });
  }

  /** Changes the limits of a running container that belongs to no compose project (those keep them in their file). */
  async updateContainerLimits(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    limits: ContainerLimitsDto,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<ContainerManagerActionResponseDto> {
    const safeId = assertSafeDockerContainerId(containerId);

    return await this.runAction(subscriptionId, itemId, options, {
      action: 'limits',
      resourceType: 'container',
      resourceId: safeId,
      command: [
        ownedGuardScript({ kind: 'container', id: safeId }),
        swarmTaskGuardScript(safeId),
        containerLimitsScript(safeId, checkedContainerLimits(limits)),
      ].join('\n'),
    });
  }

  /** Removes an unused image, volume or network (Docker refuses resources in use; nothing is forced). */
  async removeResource(
    subscriptionId: string,
    itemId: string,
    resourceType: 'image' | 'volume' | 'network',
    resourceId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<ContainerManagerActionResponseDto> {
    const id = assertSafeDockerResourceId(resourceType, resourceId);

    return await this.runAction(subscriptionId, itemId, options, {
      action: 'remove',
      resourceType,
      resourceId: id,
      // Images are shared between projects and carry no owner; volumes and networks are checked on the host.
      command:
        resourceType === 'image'
          ? `docker ${resourceType} rm ${id}`
          : `${ownedGuardScript({ kind: resourceType, id })}\ndocker ${resourceType} rm ${id}`,
    });
  }

  /** Starts the Docker setup in the background (the tab's "Install Docker"). */
  async installDocker(
    subscriptionId: string,
    itemId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
  ): Promise<{ started: boolean }> {
    const { ownerUserId } = await this.access.resolveHostTarget(subscriptionId, itemId, options);
    const started =
      this.docker.startEnsureDocker({ subscriptionId, subscriptionItemId: itemId }, (error) =>
        this.failures.notifyCollectionFailed(subscriptionId, itemId, error),
      ) ?? false;

    if (started) {
      await this.access.recordAction(subscriptionId, itemId, ownerUserId, options, {
        action: 'install',
        resourceType: 'docker',
        resourceId: itemId,
      });
    }

    return { started };
  }

  private async runAction(
    subscriptionId: string,
    itemId: string,
    options: { userId?: string; asAdmin?: boolean; actorUserId?: string },
    target: {
      action: ContainerManagerActionResponseDto['action'];
      resourceType: ContainerManagerActionResponseDto['resourceType'];
      resourceId: string;
      command: string;
    },
  ): Promise<ContainerManagerActionResponseDto> {
    const { item, ownerUserId } = await this.access.assertContainerManagerAccessWithOwner(
      subscriptionId,
      itemId,
      options,
    );
    const result = await this.host.runOnHost(item, target.command);
    const ownedBy = result.code === CONTAINER_OWNED_EXIT_CODE ? parseOwnedRefusal(result.stderr) : null;

    if (ownedBy) {
      const owner = this.owners.ownerOf(ownedBy);

      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
        message: `Managed by ${owner.label}`,
        owner,
      });
    }

    if (result.code === CONTAINER_TASK_EXIT_CODE) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: CONTAINER_MANAGER_SWARM_TASK_CODE,
        message: 'The container belongs to a swarm service: change the service instead',
      });
    }

    if (result.code === CONTAINER_COMPOSE_EXIT_CODE) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: CONTAINER_MANAGER_COMPOSE_CONTAINER_CODE,
        message: 'The container belongs to a compose project: change the limits of the project instead',
      });
    }

    if (result.code !== 0) {
      // Docker explains refusals (resource in use, not found): pass its first line on, without host details.
      const reason = (result.stderr ?? '')
        .split('\n')
        .find((line) => line.trim())
        ?.trim()
        .slice(0, 300);

      throw new ConflictException(reason || `Docker could not ${target.action} the ${target.resourceType}`);
    }

    const performedAt = new Date().toISOString();

    await this.access.recordAction(subscriptionId, itemId, ownerUserId, options, target);

    return {
      action: target.action,
      resourceType: target.resourceType,
      resourceId: target.resourceId,
      performedAt,
    };
  }
}
