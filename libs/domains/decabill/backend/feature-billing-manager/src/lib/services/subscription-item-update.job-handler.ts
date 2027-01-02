import { resolveItemProvider } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger, Optional } from '@nestjs/common';

import {
  CustomerCloudCredentialsService,
  resolveItemCredentials,
} from '../cloud-accounts/services/customer-cloud-credentials.service';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { ProvisioningServiceType, normalizeProvisioningService } from '../utils/scripts/script-dispatch.utils';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { NodeExecutionService } from './node-execution.service';
import { ProvisioningDispatchService } from './provisioning-dispatch.service';

@Injectable()
export class SubscriptionItemUpdateJobHandler {
  private readonly logger = new Logger(SubscriptionItemUpdateJobHandler.name);

  constructor(
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly provisioningDispatchService: ProvisioningDispatchService,
    private readonly nodeExecution: NodeExecutionService,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
  ) {}

  async findProvisionedItemIds(): Promise<string[]> {
    const items = await this.subscriptionItemsRepository.findProvisionedWithSshKey();

    return items.map((item) => item.id);
  }

  async updateItem(subscriptionItemId: string): Promise<void> {
    const item = await this.subscriptionItemsRepository.findByIdWithRelations(subscriptionItemId);

    if (!item) {
      throw new Error(`Subscription item ${subscriptionItemId} not found`);
    }

    const provider = resolveItemProvider(item);

    if (!provider || !item.providerReference) {
      return;
    }

    // A connected node agent runs the update; otherwise SSH with the provider's current public IP (as before).
    let sshHost: string | undefined;

    if (!(await this.nodeExecution.usesAgent(item))) {
      if (!item.sshPrivateKey) {
        return;
      }

      const credentials = await resolveItemCredentials(this.cloudCredentials, item, provider);
      const serverInfo = await this.provisioningDispatchService.getServerInfo(
        provider,
        item.providerReference,
        credentials,
      );

      if (!serverInfo?.publicIp) {
        this.logger.warn(`No public IP for item ${item.id}, skipping update`);

        return;
      }

      sshHost = serverInfo.publicIp;
    }

    const rawService = item.configSnapshot?.service as string | undefined;
    const service = normalizeProvisioningService(rawService);

    if (service === ProvisioningServiceType.Custom) {
      this.logger.log(`Skipping update for custom subscription item ${item.id}`);

      return;
    }

    if (service === ProvisioningServiceType.None) {
      this.logger.log(`Skipping update for bare server subscription item ${item.id}`);

      return;
    }

    // Any registered stack (first-party and DYNAMIC_INTEGRATED_STACK_MODULES); legacy aliases resolved.
    const stack = this.integratedStackRegistry.resolve(rawService);

    if (!stack?.buildUpdateCommand) {
      this.logger.warn(`Skipping update; integrated stack is not updatable for item ${item.id}`);

      return;
    }

    const command = stack.buildUpdateCommand();
    const result = await this.nodeExecution.exec(item, command, { purpose: 'stack-update', mode: 'durable', sshHost });

    if (result.code !== 0) {
      this.logger.error(
        `Update command failed for item ${item.id} (exit code ${result.code}): stderr=${result.stderr.slice(0, 500)}`,
      );
    } else {
      this.logger.log(`Update completed for subscription item ${item.id}`);
    }
  }
}
