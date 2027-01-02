import { type HostQuickSearchSource, ofTenant } from '@forepath/decabill/backend/util-contributor-host';

import { PromotionEntity } from '../../entities/promotion.entity';

export const promotionQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'promotions',
    area: 'admin',
    scopes: ['promotions:admin'],
    scoped: ofTenant(PromotionEntity, 'entry'),
    select: { id: 'entry.id', title: 'entry.name', subtitle: 'entry.code', number: 'entry.code' },
    columns: ['entry.name', 'entry.code'],
    orderBy: 'entry.updated_at',
    index: { entityType: 'promotions', idColumn: 'entry.id', fields: ['code', 'name', 'description'] },
  },
];
