export const QUICK_SEARCH_MAX_WORDS = 6;
export const QUICK_SEARCH_HITS_PER_GROUP = 5;
export const QUICK_SEARCH_MAX_HITS = 40;

/**
 * Equally good hits keep this order: `<area> <type>`. Kinds that are not listed follow in the order in which they are
 * registered, and after them the kinds of add-ons.
 */
export const QUICK_SEARCH_ORDER: readonly string[] = [
  'customer services',
  'customer subscriptions',
  'customer invoices',
  'customer offers',
  'customer documents',
  'customer projects',
  'customer tickets',
  'customer milestones',
  'customer article-orders',
  'customer backorders',
  'customer shipments',
  'admin services',
  'admin subscriptions',
  'admin customer-profiles',
  'admin invoices',
  'admin offers',
  'admin documents',
  'admin projects',
  'admin tickets',
  'admin milestones',
  'admin article-orders',
  'admin backorders',
  'admin shipments',
  'admin employee-profiles',
  'admin supplier-profiles',
  'admin service-plans',
  'admin service-types',
  'admin addons',
  'admin scripts',
  'admin meters',
  'admin promotions',
  'admin document-templates',
  'admin document-building-blocks',
  'admin datev-exports',
  'customer cloud-accounts',
  'admin cloud-accounts',
  'customer dns-accounts',
  'admin dns-accounts',
  'admin supplier-invoices',
  'admin inventory-articles',
  'admin inventory-warehouses',
  'admin vehicles',
  'admin users',
];
