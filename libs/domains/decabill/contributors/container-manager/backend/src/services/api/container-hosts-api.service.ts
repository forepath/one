import type {
  ContainerExecOptions,
  ContainerExecResult,
  ContainerHostOverview,
  ContainerHostsApi,
  ContainerHostTarget,
  ContainerInventory,
} from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import { inBackground } from '../../utils/background-work.utils';
import { toHostTarget } from '../../utils/compose/compose-project-targets.utils';
import { toInventory } from '../../utils/docker/container-inventory.utils';
import { ContainerAccessService } from '../hosts/container-access.service';
import { ContainerHostService } from '../hosts/container-host.service';
import { ContainerResourcesService } from '../hosts/container-resources.service';

const DEFAULT_EXEC_TIMEOUT_MS = 60_000;

/** Docker on a server for other add-ons. They check themselves who asks. */
@Injectable()
export class ContainerHostsApiService implements ContainerHostsApi {
  constructor(
    private readonly access: ContainerAccessService,
    private readonly host: ContainerHostService,
    private readonly resources: ContainerResourcesService,
  ) {}

  async getTarget(subscriptionId: string, itemId: string): Promise<ContainerHostTarget> {
    return await this.access.resolveModuleTarget(subscriptionId, itemId);
  }

  async exec(
    target: ContainerHostTarget,
    script: string,
    options: ContainerExecOptions = {},
  ): Promise<ContainerExecResult> {
    return await this.host.runOnHost(
      toHostTarget(target).item,
      script,
      options.timeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS,
      DEFAULT_EXEC_TIMEOUT_MS,
      options.input,
    );
  }

  async getOverview(target: ContainerHostTarget): Promise<ContainerHostOverview> {
    const { networks, host } = await this.resources.listResources(target.subscriptionId, target.itemId, {
      asAdmin: true,
    });

    return { networks, host };
  }

  async getInventory(subscriptionId: string, itemId: string): Promise<ContainerInventory> {
    return toInventory(await this.resources.listResources(subscriptionId, itemId, { asAdmin: true }));
  }

  inBackground<T>(work: () => T): T {
    return inBackground(work);
  }
}
