import {
  customerRecords,
  type HostQuickSearchSource,
  type QuickSearchEntity,
} from '@forepath/decabill/backend/util-contributor-host';

import { CustomerCloudAccountEntity } from '../../cloud-accounts/entities/customer-cloud-account.entity';
import { CustomerDnsAccountEntity } from '../../dns/entities/customer-dns-account.entity';

/** Own accounts at cloud, domain and DNS providers; administration hits open the customer's profile. */
function providerAccounts(
  type: 'cloud-accounts' | 'dns-accounts',
  entity: QuickSearchEntity,
  providerColumn: string,
): HostQuickSearchSource[] {
  return customerRecords({
    type,
    scope: 'cloud_accounts',
    entity,
    alias: 'account',
    select: { id: 'account.id', title: 'account.name' },
    columns: ['account.name', providerColumn],
    orderBy: 'account.updated_at',
  }).map((source) =>
    source.area === 'admin'
      ? {
          ...source,
          select: { ...source.select, parentId: 'customer.id' },
          related: { scope: 'customer_profile:admin', fields: ['subtitle', 'parentId'] },
        }
      : source,
  );
}

export const providerAccountQuickSearchSources = (): HostQuickSearchSource[] => [
  ...providerAccounts('cloud-accounts', CustomerCloudAccountEntity, 'account.provider_id'),
  ...providerAccounts('dns-accounts', CustomerDnsAccountEntity, 'account.provider_type'),
];
