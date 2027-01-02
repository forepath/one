import type {
  ContainerCreation,
  ContainersApi,
  ContainerUpdate,
  EgressGuardContainer,
  EnvironmentApplyStrategy,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ContainerCreationService } from './container-creation.service';
import { ContainerEnvironmentService } from './container-environment.service';
import { ContainerLifecycleService } from './container-lifecycle.service';
import { ContainerUpdateService } from './container-update.service';
import { EgressGuardContainersService } from './egress-guard-containers.service';

/** What other areas get as `CONTAINERS`. */
@Injectable()
export class ContainersApiService implements ContainersApi {
  constructor(
    private readonly creation: ContainerCreationService,
    private readonly updates: ContainerUpdateService,
    private readonly lifecycle: ContainerLifecycleService,
    private readonly environment: ContainerEnvironmentService,
    private readonly egressGuards: EgressGuardContainersService,
  ) {}

  createContainer(options: ContainerCreation): Promise<string> {
    return this.creation.createContainer(options);
  }

  getEnvironmentApplyStrategy(containerId: string, expectedRuntime?: string): Promise<EnvironmentApplyStrategy> {
    return this.updates.getEnvironmentApplyStrategy(containerId, expectedRuntime);
  }

  updateContainer(containerId: string, options: ContainerUpdate): Promise<string> {
    return this.updates.updateContainer(containerId, options);
  }

  startContainer(containerId: string): Promise<void> {
    return this.lifecycle.startContainer(containerId);
  }

  stopContainer(containerId: string): Promise<void> {
    return this.lifecycle.stopContainer(containerId);
  }

  restartContainer(containerId: string): Promise<void> {
    return this.lifecycle.restartContainer(containerId);
  }

  deleteContainer(containerId: string): Promise<void> {
    return this.lifecycle.deleteContainer(containerId);
  }

  removeContainersByImageNameSubstring(imageSubstrings: string[]): Promise<number> {
    return this.lifecycle.removeContainersByImageNameSubstring(imageSubstrings);
  }

  renameContainerIfNeeded(
    containerId: string,
    name: string,
  ): Promise<'renamed' | 'unchanged' | 'conflict' | 'missing'> {
    return this.lifecycle.renameContainerIfNeeded(containerId, name);
  }

  getContainerEnvironmentMap(containerId: string): Promise<Record<string, string>> {
    return this.environment.getContainerEnvironmentMap(containerId);
  }

  createEgressGuardContainer(options: EgressGuardContainer): Promise<string> {
    return this.egressGuards.createEgressGuardContainer(options);
  }
}
