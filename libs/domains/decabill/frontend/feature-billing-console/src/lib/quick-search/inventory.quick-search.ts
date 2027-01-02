import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const inventoryQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'inventory-articles': {
      label: $localize`:@@featureInventoryNav-articles:Articles`,
      icon: 'box2',
      link: openInArea({ admin: ({ id }) => page('/administration/inventory/articles', id) }),
    },
    'inventory-warehouses': {
      label: $localize`:@@featureInventoryNav-warehouses:Warehouses`,
      icon: 'building',
      link: openInArea({
        admin: ({ id }) => ({ commands: ['/administration/inventory'], queryParams: { warehouse: id } }),
      }),
    },
  }),
  pageTexts: () => ({
    '/administration/inventory': {
      keywords: $localize`:@@featureQuickSearch-kwInventory:warehouse, stock, article, compartment`,
    },
  }),
};
