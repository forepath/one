import { customerRecords, type QuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';

import { NETWORK_MANAGER_MODULE_KEY } from '../constants/network-manager.constants';
import { NETWORK_FIREWALL_PRESETS_PAGE_ID, NETWORK_IPS_PRESETS_PAGE_ID } from '../constants/network-presets.constants';
import { NetworkManagerPresetEntity } from '../entities/network-manager-preset.entity';

const presets = (kind: 'firewall' | 'ips', page: string): QuickSearchSource[] =>
  customerRecords({
    type: `${NETWORK_MANAGER_MODULE_KEY}.${kind}-preset`,
    page,
    scope: 'network',
    owner: 'with-shared',
    entity: NetworkManagerPresetEntity,
    alias: 'preset',
    select: { id: 'preset.id', title: 'preset.name' },
    columns: ['preset.name'],
    orderBy: 'preset.updated_at',
    refine: (qb) => qb.andWhere('preset.kind = :presetKind', { presetKind: kind }),
  });

/** Firewall and IDS / IPS presets of the quick search, with the conditions of their list routes. */
export const NETWORK_QUICK_SEARCH: readonly QuickSearchSource[] = [
  ...presets('firewall', NETWORK_FIREWALL_PRESETS_PAGE_ID),
  ...presets('ips', NETWORK_IPS_PRESETS_PAGE_ID),
];
