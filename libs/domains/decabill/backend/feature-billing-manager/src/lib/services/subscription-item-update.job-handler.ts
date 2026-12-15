import { Injectable, Logger } from '@nestjs/common';

import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { getProvisioningCredentials } from '../utils/provider-env-defaults.utils';
import { resolveItemProvider } from '../utils/provider-selection.utils';
import { canonicalizeIntegratedProvisioningService } from '../utils/scripts/integrated-provisioning-service';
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

      const credentials = getProvisioningCredentials(provider, item.serviceType?.providerDefaults);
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

    const stackKey = canonicalizeIntegratedProvisioningService(rawService ?? '');
    const stack = stackKey ? this.integratedStackRegistry.get(stackKey) : undefined;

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
