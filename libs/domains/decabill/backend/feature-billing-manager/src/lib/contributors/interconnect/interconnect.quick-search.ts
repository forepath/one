import { customerRecords, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import { INTERCONNECT_MODULE_KEY, INTERCONNECT_NAVIGATION_ENTRY_ID } from './constants/interconnect.constants';
import { InterconnectNetworkEntity } from './entities/interconnect-network.entity';

/** Private networks of the quick search, by name or address range; peered networks of others are never found. */
export const INTERCONNECT_QUICK_SEARCH: readonly QuickSearchSource[] = customerRecords({
  type: `${INTERCONNECT_MODULE_KEY}.network`,
  page: INTERCONNECT_NAVIGATION_ENTRY_ID,
  scope: 'interconnect',
  entity: InterconnectNetworkEntity,
  alias: 'network',
  select: { id: 'network.id', title: 'network.name', subtitle: 'network.ipv4_cidr' },
  columns: ['network.name', 'network.ipv4_cidr', 'network.ipv6_cidr'],
  orderBy: 'network.updated_at',
});
