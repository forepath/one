/** Wait for the next key before the server is asked. */
export const QUICK_SEARCH_DEBOUNCE_MS = 250;
export const QUICK_SEARCH_MAX_PAGES = 8;

/** Groups are shown in this order. Kinds that are not listed follow as the console names them. */
export const QUICK_SEARCH_KIND_ORDER: readonly string[] = [
  'services',
  'customer-profiles',
  'subscriptions',
  'invoices',
  'offers',
  'documents',
  'projects',
  'tickets',
  'milestones',
  'article-orders',
  'backorders',
  'shipments',
  'supplier-profiles',
  'supplier-invoices',
  'employee-profiles',
  'users',
  'cloud-accounts',
  'dns-accounts',
  'service-plans',
  'service-types',
  'addons',
  'scripts',
  'meters',
  'promotions',
  'inventory-articles',
  'inventory-warehouses',
  'vehicles',
  'document-templates',
  'document-building-blocks',
  'datev-exports',
];
