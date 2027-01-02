import { type HostQuickSearchSource, ofTenant } from '@forepath/decabill/backend/util-contributor-host';

import { InventoryArticleEntity } from '../../inventory/entities/inventory-article.entity';
import { InventoryWarehouseEntity } from '../../inventory/entities/inventory-warehouse.entity';

export const inventoryQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'inventory-articles',
    area: 'admin',
    scopes: ['inventory:admin'],
    scoped: ofTenant(InventoryArticleEntity, 'article'),
    select: {
      id: 'article.id',
      title: 'article.name',
      subtitle: 'article.article_number',
      number: 'article.article_number',
    },
    columns: [
      'article.name',
      'article.article_number',
      'article.ean',
      'article.manufacturer_part_number',
      'article.supplier_article_number',
    ],
    orderBy: 'article.updated_at',
  },
  {
    type: 'inventory-warehouses',
    area: 'admin',
    scopes: ['inventory:admin'],
    scoped: ofTenant(InventoryWarehouseEntity, 'warehouse'),
    select: { id: 'warehouse.id', title: 'warehouse.name', subtitle: 'warehouse.code', number: 'warehouse.code' },
    columns: ['warehouse.name', 'warehouse.code', 'warehouse.city'],
    orderBy: 'warehouse.updated_at',
  },
];
