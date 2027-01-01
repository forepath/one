import type { QuickSearchCoreType, QuickSearchRecord } from '@forepath/decabill/frontend/data-access-billing-console';

import type { QuickSearchKind, QuickSearchLink } from './quick-search-kinds.types';

/** Name and icon per kind of record, in the order the groups are shown. Call after the locale is loaded. */
export function quickSearchRecordKinds(): Record<QuickSearchCoreType, QuickSearchKind> {
  return {
    services: { label: $localize`:@@featureOverview-tabServices:Services`, icon: 'hdd-network' },
    'customer-profiles': { label: $localize`:@@featureContainer-adminProfiles:Customers`, icon: 'person-badge' },
    subscriptions: { label: $localize`:@@featureContainer-adminSubscriptions:Subscriptions`, icon: 'collection' },
    invoices: { label: $localize`:@@featureContainer-invoicesTitle:Invoices`, icon: 'receipt' },
    offers: { label: $localize`:@@featureContainer-offers:Offers`, icon: 'file-earmark-text' },
    documents: { label: $localize`:@@featureContainer-documents:Documents`, icon: 'file-earmark-check' },
    projects: { label: $localize`:@@featureContainer-projects:Projects`, icon: 'kanban' },
    tickets: { label: $localize`:@@featureQuickSearch-tickets:Tickets`, icon: 'card-checklist' },
    milestones: { label: $localize`:@@featureProjectDetail-tabMilestones:Milestones`, icon: 'flag' },
    'article-orders': { label: $localize`:@@featureContainer-adminArticleOrders:Goods`, icon: 'bag-check' },
    backorders: { label: $localize`:@@featureContainer-adminBackorders:Backorders`, icon: 'box-seam' },
    shipments: { label: $localize`:@@featureContainer-adminShipments:Shipments`, icon: 'truck' },
    'supplier-profiles': { label: $localize`:@@featureContainer-adminSupplierProfiles:Suppliers`, icon: 'shop' },
    'supplier-invoices': {
      label: $localize`:@@featureQuickSearch-supplierInvoices:Supplier invoices`,
      icon: 'receipt-cutoff',
    },
    'employee-profiles': {
      label: $localize`:@@featureContainer-adminEmployeeProfiles:Employees`,
      icon: 'person-vcard',
    },
    users: { label: $localize`:@@featureContainer-users:Users`, icon: 'people' },
    'cloud-accounts': { label: $localize`:@@featureCloudAccounts-title:Cloud accounts`, icon: 'cloud' },
    'dns-accounts': { label: $localize`:@@featureDnsAccounts-title:DNS accounts`, icon: 'globe2' },
    'service-plans': { label: $localize`:@@featureContainer-servicePlans:Plans`, icon: 'cart' },
    'service-types': { label: $localize`:@@featureContainer-serviceTypes:Providers`, icon: 'box' },
    addons: { label: $localize`:@@featureContainer-addons:Add-ons`, icon: 'puzzle' },
    scripts: { label: $localize`:@@featureContainer-scripts:Scripts`, icon: 'sliders' },
    meters: { label: $localize`:@@featureContainer-meters:Meters`, icon: 'speedometer2' },
    promotions: { label: $localize`:@@featureContainer-promotions:Promotions`, icon: 'tag' },
    'inventory-articles': { label: $localize`:@@featureInventoryNav-articles:Articles`, icon: 'box2' },
    'inventory-warehouses': { label: $localize`:@@featureInventoryNav-warehouses:Warehouses`, icon: 'building' },
    vehicles: { label: $localize`:@@featureVehiclesNav-overview:Vehicles`, icon: 'car-front' },
    'document-templates': {
      label: $localize`:@@featureContainer-adminDocumentTemplates:Templates`,
      icon: 'file-earmark-ruled',
    },
    'document-building-blocks': {
      label: $localize`:@@featureContainer-adminDocumentBlocks:Building blocks`,
      icon: 'puzzle',
    },
    'datev-exports': {
      label: $localize`:@@featureContainer-adminDatevExports:DATEV`,
      icon: 'file-earmark-spreadsheet',
    },
  };
}

/** Page of the record; records without a page of their own open their list, filtered to them. */
export function quickSearchRecordLink(record: QuickSearchRecord): QuickSearchLink {
  return record.area === 'admin' ? adminLink(record) : customerLink(record);
}

const page = (...commands: string[]): QuickSearchLink => ({ commands });
const list = (path: string, key: string, text: string): QuickSearchLink => ({
  commands: [path],
  queryParams: { [key]: text },
});

function customerLink(record: QuickSearchRecord): QuickSearchLink {
  const { id, title, number, parentId, section } = record;
  const text = number ?? title;

  switch (record.type) {
    case 'services':
      return section === 'detail' && parentId
        ? page('/subscriptions', parentId, 'services', id)
        : list('/orders/subscriptions', 'sub-q', text);
    case 'invoices':
      return section === 'history'
        ? { commands: ['/invoices'], queryParams: { tab: 'history', 'hist-q': text } }
        : { commands: ['/invoices'], queryParams: { tab: 'open', 'open-q': text } };
    case 'offers':
      return section === 'history'
        ? { commands: ['/offers'], queryParams: { tab: 'history', 'hist-q': text } }
        : { commands: ['/offers'], queryParams: { tab: 'open', 'pend-q': text } };
    case 'documents':
      return page('/documents', id);
    case 'projects':
      return page('/projects', id);
    case 'tickets':
      return parentId ? page('/projects', parentId, 'board') : page('/projects');
    case 'milestones':
      return parentId ? page('/projects', parentId, 'milestones') : page('/projects');
    case 'article-orders':
      return list('/orders/articles', 'ao-q', text);
    case 'backorders':
      return page('/orders/backorders');
    case 'shipments':
      return page('/orders/shipments');
    case 'cloud-accounts':
      return page('/cloud-accounts', id);
    case 'dns-accounts':
      return page('/cloud-accounts/dns', id);
    default:
      return list('/orders/subscriptions', 'sub-q', text);
  }
}

function adminLink(record: QuickSearchRecord): QuickSearchLink {
  const { id, title, number, parentId, section } = record;
  const text = number ?? title;

  switch (record.type) {
    case 'services':
      return section === 'detail' && parentId
        ? page('/administration/subscriptions', parentId, 'services', id)
        : list('/administration/subscriptions', 'sub-q', text);
    case 'subscriptions':
      return list('/administration/subscriptions', 'sub-q', text);
    case 'invoices':
      return { commands: ['/administration/billing'], queryParams: { perspective: 'customer', 'inv-q': text } };
    case 'supplier-invoices':
      return { commands: ['/administration/billing'], queryParams: { perspective: 'supplier', 'sinv-q': text } };
    case 'offers':
      return list('/administration/offers', 'off-q', text);
    case 'documents':
      return page('/administration/documents', id);
    case 'projects':
      return page('/administration/projects', id);
    case 'tickets':
      return page('/administration/projects', ...(parentId ? [parentId, 'board'] : []));
    case 'milestones':
      return page('/administration/projects', ...(parentId ? [parentId, 'milestones'] : []));
    case 'article-orders':
      return list('/administration/article-orders', 'ord-q', text);
    case 'backorders':
      return list('/administration/backorders', 'bo-q', text);
    case 'shipments':
      return list('/administration/shipments', 'ashp-q', text);
    case 'cloud-accounts':
    case 'dns-accounts':
      // Accounts are managed on the profile of their customer.
      return page('/administration/customer-profiles', ...(parentId ? [parentId, record.type] : []));
    case 'inventory-articles':
      return page('/administration/inventory/articles', id);
    case 'inventory-warehouses':
      return list('/administration/inventory', 'warehouse', id);
    case 'vehicles':
      return page('/administration/vehicles', id);
    case 'document-templates':
      return page('/administration/documents/templates', id);
    case 'document-building-blocks':
      return page('/administration/documents/building-blocks', id);
    case 'users':
      return parentId ? page('/administration/customer-profiles', parentId) : page('/users');
    case 'customer-profiles':
    case 'employee-profiles':
    case 'supplier-profiles':
      return page(`/administration/${record.type}`, id);
    default:
      // Catalog, promotions, DATEV exports: the list is the page.
      return list(`/administration/${record.type}`, 'q', text);
  }
}
