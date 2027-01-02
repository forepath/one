import type { SettingsLabels, SettingsCategoryLabel } from '@forepath/shared/frontend/util-contributor-ui';

import { ACCOUNTING_SETTING_LABELS } from './constants/accounting-setting-labels.constants';
import { CATALOG_SETTING_LABELS } from './constants/catalog-setting-labels.constants';
import { COST_CENTERS_SETTING_LABELS } from './constants/cost-centers-setting-labels.constants';
import { DATEV_SETTING_LABELS } from './constants/datev-setting-labels.constants';
import { DNS_SETTING_LABELS } from './constants/dns-setting-labels.constants';
import { DOCUMENTS_SETTING_LABELS } from './constants/documents-setting-labels.constants';
import { DUNNING_SETTING_LABELS } from './constants/dunning-setting-labels.constants';
import { FILES_SETTING_LABELS } from './constants/files-setting-labels.constants';
import { INVENTORY_SETTING_LABELS } from './constants/inventory-setting-labels.constants';
import { INVOICES_SETTING_LABELS } from './constants/invoices-setting-labels.constants';
import { LETTERS_SETTING_LABELS } from './constants/letters-setting-labels.constants';
import { NODE_AGENTS_SETTING_LABELS } from './constants/node-agents-setting-labels.constants';
import { NOTIFICATIONS_SETTING_LABELS } from './constants/notifications-setting-labels.constants';
import { OFFERS_SETTING_LABELS } from './constants/offers-setting-labels.constants';
import { PAYMENTS_SETTING_LABELS } from './constants/payments-setting-labels.constants';
import { PROJECTS_SETTING_LABELS } from './constants/projects-setting-labels.constants';
import { PROVISIONING_SETTING_LABELS } from './constants/provisioning-setting-labels.constants';
import { SPOOLER_SETTING_LABELS } from './constants/spooler-setting-labels.constants';
import { SUBSCRIPTIONS_SETTING_LABELS } from './constants/subscriptions-setting-labels.constants';
import { UPDATES_SETTING_LABELS } from './constants/updates-setting-labels.constants';
import { VEHICLES_SETTING_LABELS } from './constants/vehicles-setting-labels.constants';
import { WITHDRAWAL_SETTING_LABELS } from './constants/withdrawal-setting-labels.constants';

/** Category prefix of add-on module settings (`addons_<moduleKey>`, one category per module). */
const ADDON_SETTINGS_CATEGORY_PREFIX = 'addons_';

/**
 * Label of a per-module add-on category (Administration → Settings → Add-ons → <module display name>): the module's
 * display name (the group of its settings), the module key without one.
 */
export function billingSettingsCategoryFallback(
  id: string,
  settings: readonly { group?: string | null }[],
): SettingsCategoryLabel | undefined {
  if (!id.startsWith(ADDON_SETTINGS_CATEGORY_PREFIX)) {
    return undefined;
  }

  return {
    icon: 'puzzle',
    section: $localize`:@@featureBillingSettings-section-addons:Add-ons`,
    label: settings.find((setting) => setting.group)?.group ?? id.slice(ADDON_SETTINGS_CATEGORY_PREFIX.length),
    hideGroupHeadings: true,
  };
}

/** Localized labels of the backend settings catalog (Administration → Settings). */
export const BILLING_SETTINGS_LABELS: SettingsLabels = {
  categoryFallback: billingSettingsCategoryFallback,
  categories: {
    issuer: {
      icon: 'building',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-issuer:Issuer`,
    },
    documents: {
      icon: 'file-earmark-text',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-documents:Documents`,
    },
    tax: {
      icon: 'percent',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-tax:Tax`,
    },
    withdrawal: {
      icon: 'arrow-return-left',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-withdrawal:Withdrawal`,
    },
    payments: {
      icon: 'credit-card',
      section: $localize`:@@featureBillingSettings-section-payments:Payments`,
      label: $localize`:@@featureBillingSettings-category-payments:Payments`,
    },
    dunning: {
      icon: 'envelope-exclamation',
      section: $localize`:@@featureBillingSettings-section-payments:Payments`,
      label: $localize`:@@featureBillingSettings-category-dunning:Dunning`,
    },
    collection: {
      icon: 'briefcase',
      section: $localize`:@@featureBillingSettings-section-payments:Payments`,
      label: $localize`:@@featureBillingSettings-category-collection:Collection`,
    },
    email: {
      icon: 'envelope',
      section: $localize`:@@featureBillingSettings-section-communication:Communication`,
      label: $localize`:@@featureBillingSettings-category-email:Email`,
    },
    postal: {
      icon: 'mailbox',
      section: $localize`:@@featureBillingSettings-section-communication:Communication`,
      label: $localize`:@@featureBillingSettings-category-postal:Postal delivery`,
    },
    links: {
      icon: 'link-45deg',
      section: $localize`:@@featureBillingSettings-section-communication:Communication`,
      label: $localize`:@@featureBillingSettings-category-links:Console links`,
    },
    datev: {
      icon: 'box-arrow-up-right',
      section: $localize`:@@featureBillingSettings-section-bookkeeping:Bookkeeping`,
      label: $localize`:@@featureBillingSettings-category-datev:DATEV export`,
    },
    accounting: {
      icon: 'journal-bookmark',
      section: $localize`:@@featureBillingSettings-section-bookkeeping:Bookkeeping`,
      label: $localize`:@@featureBillingSettings-category-accounting:Accounting`,
    },
    cost_centers: {
      icon: 'diagram-3',
      section: $localize`:@@featureBillingSettings-section-bookkeeping:Bookkeeping`,
      label: $localize`:@@featureBillingSettings-category-cost_centers:Cost accounting`,
    },
    fleet: {
      icon: 'car-front',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-fleet:Fleet`,
    },
    price_recalc: {
      icon: 'arrow-repeat',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-price_recalc:Price recalculation`,
    },
    provisioning: {
      icon: 'server',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-provisioning:Provisioning`,
    },
    providers_provisioning: {
      icon: 'hdd-stack',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_provisioning:Provisioning`,
    },
    providers_dns: {
      icon: 'globe2',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_dns:DNS`,
    },
    providers_payment: {
      icon: 'credit-card-2-front',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_payment:Payment`,
    },
    providers_postal: {
      icon: 'mailbox2',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_postal:Postal`,
    },
    providers_collection: {
      icon: 'briefcase',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_collection:Collection`,
    },
    files: {
      icon: 'folder2-open',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-files:Files`,
    },
    background_jobs: {
      icon: 'clock-history',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-background_jobs:Background jobs`,
    },
  },
  // One file per business area. It moves into the library of the area.
  settings: {
    ...ACCOUNTING_SETTING_LABELS,
    ...CATALOG_SETTING_LABELS,
    ...COST_CENTERS_SETTING_LABELS,
    ...DATEV_SETTING_LABELS,
    ...DNS_SETTING_LABELS,
    ...DOCUMENTS_SETTING_LABELS,
    ...DUNNING_SETTING_LABELS,
    ...FILES_SETTING_LABELS,
    ...INVENTORY_SETTING_LABELS,
    ...INVOICES_SETTING_LABELS,
    ...LETTERS_SETTING_LABELS,
    ...NODE_AGENTS_SETTING_LABELS,
    ...NOTIFICATIONS_SETTING_LABELS,
    ...OFFERS_SETTING_LABELS,
    ...PAYMENTS_SETTING_LABELS,
    ...PROJECTS_SETTING_LABELS,
    ...PROVISIONING_SETTING_LABELS,
    ...SPOOLER_SETTING_LABELS,
    ...SUBSCRIPTIONS_SETTING_LABELS,
    ...UPDATES_SETTING_LABELS,
    ...VEHICLES_SETTING_LABELS,
    ...WITHDRAWAL_SETTING_LABELS,
  },
};
