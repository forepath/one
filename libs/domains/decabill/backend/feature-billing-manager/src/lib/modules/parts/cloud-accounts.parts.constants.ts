import { AdminCustomerCloudAccountsController } from '../../cloud-accounts/controllers/admin-customer-cloud-accounts.controller';
import { CustomerCloudAccountsController } from '../../cloud-accounts/controllers/customer-cloud-accounts.controller';
import {
  CustomerCloudAccountEntity,
  CustomerCloudAccountServiceTypeEntity,
} from '../../cloud-accounts/entities/customer-cloud-account.entity';
import { CustomerCloudAccountNoticesService } from '../../cloud-accounts/services/customer-cloud-account-notices.service';
import { CustomerCloudAccountsService } from '../../cloud-accounts/services/customer-cloud-accounts.service';
import { CustomerCloudCredentialsService } from '../../cloud-accounts/services/customer-cloud-credentials.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for accounts of customers at providers. */
export const CLOUD_ACCOUNTS_PARTS = {
  controllers: { accounts: [CustomerCloudAccountsController, AdminCustomerCloudAccountsController] },
  entities: { accounts: [CustomerCloudAccountEntity], serviceTypes: [CustomerCloudAccountServiceTypeEntity] },
  providers: [CustomerCloudCredentialsService, CustomerCloudAccountsService, CustomerCloudAccountNoticesService],
  exports: [],
} satisfies AreaModuleParts;
