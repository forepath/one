import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { CloudAccountsEmailsService } from '../../notifications/cloud-accounts/cloud-accounts-emails.service';
import { ACCOUNT_PROVIDERS, ACCOUNT_SERVICES } from '../constants/cloud-accounts.tokens';
import { CustomerCloudAccountEntity } from '../entities/customer-cloud-account.entity';
import type { AccountProvidersApi } from '../types/account-providers.types';
import type { AccountServicesApi } from '../types/account-services.types';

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
    @Inject(ACCOUNT_PROVIDERS) private readonly providers: AccountProvidersApi,
    @Inject(ACCOUNT_SERVICES) private readonly services: AccountServicesApi,
    @Optional() private readonly email?: CloudAccountsEmailsService,
  ) {}

  async credentialsRejected(
    account: Pick<CustomerCloudAccountEntity, 'userId' | 'name' | 'providerId'>,
  ): Promise<void> {
    try {
      await this.email?.publishCustomerCloudAccountInvalid(account.userId, {
        accountName: account.name,
        providerName: this.providers.find(account.providerId)?.displayName ?? account.providerId,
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
        providerName: this.providers.find(account.providerId)?.displayName ?? account.providerId,
      });
    } catch (error) {
      this.logger.warn(`Failed to send the cloud account lock notice: ${(error as Error).message}`);
    }
  }

  async serverLeftInCustomerCloud(
    subscription: { id: string },
    item: { customerCloudAccountId?: string | null; providerReference?: string | null },
  ): Promise<void> {
    try {
      const details = await this.services.findSubscription(subscription.id);

      if (!details) {
        return;
      }

      const account = item.customerCloudAccountId
        ? await this.dataSource
            .getRepository(CustomerCloudAccountEntity)
            .findOne({ where: { id: item.customerCloudAccountId } })
        : null;

      await this.email?.publishCustomerCloudServerLeft(details, details.planName, {
        accountName: account?.name ?? '',
        serverId: item.providerReference ?? '',
      });
    } catch (error) {
      this.logger.warn(`Failed to send the left-in-cloud notice: ${(error as Error).message}`);
    }
  }
}
