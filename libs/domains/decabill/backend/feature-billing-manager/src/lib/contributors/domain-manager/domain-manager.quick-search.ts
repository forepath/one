import { customerRecords, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import { DOMAIN_MODULE_KEY, DOMAIN_NAVIGATION_ENTRY_ID } from './constants/domain-manager.constants';
import { DomainEntity } from './entities/domain.entity';

/** Registered domains of the quick search, with the conditions of their list routes. */
export const DOMAIN_QUICK_SEARCH: readonly QuickSearchSource[] = customerRecords({
  type: `${DOMAIN_MODULE_KEY}.domain`,
  page: DOMAIN_NAVIGATION_ENTRY_ID,
  scope: 'domains',
  entity: DomainEntity,
  alias: 'domain',
  select: { id: 'domain.id', title: 'domain.name' },
  columns: ['domain.name'],
  orderBy: 'domain.updated_at',
  domainNames: true,
});
