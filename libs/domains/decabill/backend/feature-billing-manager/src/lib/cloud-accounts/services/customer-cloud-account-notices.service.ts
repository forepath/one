import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { ServicePlanEntity } from '../../entities/service-plan.entity';
import type { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity } from '../../entities/subscription.entity';
import { CloudAccountsEmailsService } from '../../notifications/cloud-accounts/cloud-accounts-emails.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import { CustomerCloudAccountEntity } from '../entities/customer-cloud-account.entity';

/**
 * Customer emails about cloud accounts (SERVICE routing group): rejected credentials, locks by staff and servers left
 * in the customer's cloud after a failed teardown. In-app notices follow from the webhook events (see the in-app
 * notification rules). Best effort: never throws.
 */
@Injectable()
export class CustomerCloudAccountNoticesService {
  private readonly logger = new Logger(CustomerCloudAccountNoticesService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly providerRegistry: ProviderRegistryService,
    @Optional() private readonly email?: CloudAccountsEmailsService,
  ) {}

  async credentialsRejected(
    account: Pick<CustomerCloudAccountEntity, 'userId' | 'name' | 'providerId'>,
  ): Promise<void> {
    try {
      await this.email?.publishCustomerCloudAccountInvalid(account.userId, {
        accountName: account.name,
        providerName: this.providerRegistry.getProvider(account.providerId)?.displayName ?? account.providerId,
      });
    } catch (error) {
      this.logger.warn(`Failed to send the cloud account notice: ${(error as Error).message}`);
    }
  }

  async lockChanged(
    account: Pick<CustomerCloudAccountEntity, 'userId' | 'name' | 'providerId'>,
    change: 'locked' | 'unlocked',
  ): Promise<void> {
    try {
      await this.email?.publishCustomerAccountLock(`customer_cloud_account.${change}`, account.userId, {
        accountName: account.name,
        providerName: this.providerRegistry.getProvider(account.providerId)?.displayName ?? account.providerId,
      });
    } catch (error) {
      this.logger.warn(`Failed to send the cloud account lock notice: ${(error as Error).message}`);
    }
  }

  async serverLeftInCustomerCloud(
    subscription: { id: string },
    item: Pick<SubscriptionItemEntity, 'customerCloudAccountId' | 'providerReference'>,
  ): Promise<void> {
    try {
      const fullSubscription = await this.dataSource
        .getRepository(SubscriptionEntity)
        .findOne({ where: { id: subscription.id } });

      if (!fullSubscription) {
        return;
      }

      const [account, plan] = await Promise.all([
        item.customerCloudAccountId
          ? this.dataSource
              .getRepository(CustomerCloudAccountEntity)
              .findOne({ where: { id: item.customerCloudAccountId } })
          : null,
        this.dataSource.getRepository(ServicePlanEntity).findOne({ where: { id: fullSubscription.planId } }),
      ]);

      await this.email?.publishCustomerCloudServerLeft(fullSubscription, plan?.name ?? '', {
        accountName: account?.name ?? '',
        serverId: item.providerReference ?? '',
      });
    } catch (error) {
      this.logger.warn(`Failed to send the left-in-cloud notice: ${(error as Error).message}`);
    }
  }
}
