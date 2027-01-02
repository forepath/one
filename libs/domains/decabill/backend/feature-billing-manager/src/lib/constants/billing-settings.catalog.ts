import { ADDON_SETTINGS_CATEGORY_PREFIX } from '@forepath/decabill/backend/util-contributor-host';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { BILLING_SETTINGS_CATEGORIES, type BillingSettingsCategory } from './billing-settings-categories.constants';
import { ACCOUNTING_SETTINGS } from './settings/accounting.settings';
import { CATALOG_SETTINGS } from './settings/catalog.settings';
import { COST_CENTERS_SETTINGS } from './settings/cost-centers.settings';
import { DATEV_SETTINGS } from './settings/datev.settings';
import { DNS_SETTINGS } from './settings/dns.settings';
import { DOCUMENTS_SETTINGS } from './settings/documents.settings';
import { DUNNING_SETTINGS } from './settings/dunning.settings';
import { FILES_SETTINGS } from './settings/files.settings';
import { INVENTORY_SETTINGS } from './settings/inventory.settings';
import { INVOICES_SETTINGS } from './settings/invoices.settings';
import { LETTERS_SETTINGS } from './settings/letters.settings';
import { NODE_AGENTS_SETTINGS } from './settings/node-agents.settings';
import { NOTIFICATIONS_SETTINGS } from './settings/notifications.settings';
import { OFFERS_SETTINGS } from './settings/offers.settings';
import { PAYMENTS_SETTINGS } from './settings/payments.settings';
import { PROJECTS_SETTINGS } from './settings/projects.settings';
import { PROVISIONING_SETTINGS } from './settings/provisioning.settings';
import { SPOOLER_SETTINGS } from './settings/spooler.settings';
import { SUBSCRIPTIONS_SETTINGS } from './settings/subscriptions.settings';
import { UPDATES_SETTINGS } from './settings/updates.settings';
import { VEHICLES_SETTINGS } from './settings/vehicles.settings';
import { WITHDRAWAL_SETTINGS } from './settings/withdrawal.settings';

/** The categories of the add-ons, one each, are shown after this one. */
const ADDON_SETTINGS_CATEGORIES_AFTER: BillingSettingsCategory = 'providers_collection';

/**
 * Billing manager settings overridable from the console (Administration → Settings).
 *
 * Resolution: tenant override → override for all tenants → environment variable. `scope: 'tenant'` marks
 * settings read per request / job inside the tenant context (or resolved for an explicit tenant); all others
 * are deployment-wide.
 *
 * Deliberately excluded: infrastructure (database, Valkey, OpenSearch, file storage, ports, namespaces),
 * cryptography (`ENCRYPTION_KEY`, `BILLING_FILE_SIGNING_SECRET`), authentication / CORS / rate limits, tenancy
 * (`TENANTS*`, `TENANTS_ALLOW_GLOBAL_VIEWS`), dynamic provider plugins (code loading) and settings managed
 * elsewhere in the console (per service type provider defaults).
 *
 * One file per business area. Each file moves into the library of its area.
 */
export const BILLING_SETTINGS: readonly SettingDefinition[] = [
  ...ACCOUNTING_SETTINGS,
  ...CATALOG_SETTINGS,
  ...COST_CENTERS_SETTINGS,
  ...DATEV_SETTINGS,
  ...DNS_SETTINGS,
  ...DOCUMENTS_SETTINGS,
  ...DUNNING_SETTINGS,
  ...FILES_SETTINGS,
  ...INVENTORY_SETTINGS,
  ...INVOICES_SETTINGS,
  ...LETTERS_SETTINGS,
  ...NODE_AGENTS_SETTINGS,
  ...NOTIFICATIONS_SETTINGS,
  ...OFFERS_SETTINGS,
  ...PAYMENTS_SETTINGS,
  ...PROJECTS_SETTINGS,
  ...PROVISIONING_SETTINGS,
  ...SPOOLER_SETTINGS,
  ...SUBSCRIPTIONS_SETTINGS,
  ...UPDATES_SETTINGS,
  ...VEHICLES_SETTINGS,
  ...WITHDRAWAL_SETTINGS,
];

/** Order on the page within the categories that several areas share. */
export const BILLING_SETTINGS_ORDER: readonly string[] = [
  'LETS_ENCRYPT_EMAIL',
  'BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS',
  'BILLING_PUBLIC_API_URL',
  'BILLING_SCRIPT_REMOTE_DELIVERY',
  'BILLING_SCRIPT_PAYLOAD_TTL_MINUTES',
  'BILLING_NODE_AGENT_DELIVERY',
  'BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES',
  'BILLING_NODE_AGENT_KEY_ROTATION_DAYS',
  'BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS',
  'BILLING_NODE_AGENT_HEARTBEAT_SECONDS',
  'BILLING_NODE_AGENT_METRICS_SECONDS',
  'BILLING_NODE_AGENT_METRICS_RETENTION_DAYS',
  'BILLING_NODE_AGENT_ACTION_TTL_HOURS',
  'BILLING_NODE_AGENT_LISTEN_PORT',
  'BILLING_NODE_AGENT_SOCKET_URL',
  'BILLING_DEFAULT_PAYMENT_DUE_DAYS',
  'BILLING_DEFAULT_DELIVERY_TERMS_CODE',
  'BILLING_DEFAULT_DELIVERY_TERMS_PLACE',
  'BILLING_DEFAULT_DELIVERY_TERMS_TEXT',
  'BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN',
  'BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE',
  'BILLING_DEFAULT_LANGUAGE',
  'BILLING_OFFER_INVOICING_MODE',
  'BILLING_OFFER_INVOICE_DELAY_DAYS',
  'BILLING_EINVOICE_FORMAT',
  'BILLING_DOCUMENT_LOGO',
  'BILLING_DOCUMENT_BRAND_COLOR',
  'DOCUMENT_DEFAULT_EXPIRY_DAYS',
  'DOCUMENT_REMINDER_FIRST_DAYS',
  'DOCUMENT_REMINDER_INTERVAL_DAYS',
  'DOCUMENT_ALLOW_PAPER_DEFAULT',
  'DOCUMENT_SIGNING_CONSENT_TEXT',
  'DOCUMENT_SIGNING_CONSENT_TEXT_EN',
  'DOCUMENT_SIGNING_CONSENT_TEXT_DE',
  'DOCUMENT_SIGNING_CODE_TTL_MINUTES',
  'BILLING_SKIP_FILE_CACHE',
  'BILLING_SPOOLER_RETENTION_DAYS',
  'DECABILL_TICKET_ATTACHMENT_MAX_BYTES',
  'BILLING_SCHEDULER_INTERVAL',
  'BILLING_SCHEDULER_BATCH_SIZE',
  'EXPIRATION_SCHEDULER_INTERVAL',
  'EXPIRATION_SCHEDULER_BATCH_SIZE',
  'WITHDRAWAL_SCHEDULER_INTERVAL',
  'WITHDRAWAL_SCHEDULER_BATCH_SIZE',
  'INSTANT_CANCEL_SCHEDULER_INTERVAL',
  'INSTANT_CANCEL_SCHEDULER_BATCH_SIZE',
  'PROVISIONING_SCHEDULER_INTERVAL',
  'PROVISIONING_SCHEDULER_BATCH_SIZE',
  'CONFIG_CHANGE_SCHEDULER_INTERVAL',
  'CONFIG_CHANGE_SCHEDULER_BATCH_SIZE',
  'CONFIG_CHANGE_PROCESSING_TIMEOUT_MS',
  'SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL',
  'SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL',
  'NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL',
  'BILLING_ADDON_METRICS_COLLECT_INTERVAL',
  'BILLING_ADDON_METRICS_RETENTION_DAYS',
  'REMINDER_SCHEDULER_INTERVAL',
  'REMINDER_SCHEDULER_BATCH_SIZE',
  'REMINDER_DAYS',
  'BACKORDER_RETRY_INTERVAL_MS',
  'BACKORDER_RETRY_BATCH_SIZE',
  'INVOICE_OVERDUE_SCHEDULER_INTERVAL',
  'INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE',
  'DUNNING_SCHEDULER_INTERVAL',
  'DUNNING_SCHEDULER_BATCH_SIZE',
  'INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL',
  'INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE',
  'OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL',
  'SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL',
  'OFFER_EXPIRATION_SCHEDULER_INTERVAL',
  'OFFER_FULFILLMENT_SCHEDULER_INTERVAL',
  'OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL',
  'SPOOLER_COORDINATOR_INTERVAL',
  'BILLING_METER_COLLECT_ENABLED',
  'BILLING_METER_COLLECT_INTERVAL',
  'BILLING_METER_COLLECT_BATCH_SIZE',
  'BILLING_CONTRIBUTOR_COLLECT_ENABLED',
  'BILLING_CONTRIBUTOR_COLLECT_INTERVAL',
  'STATUS_POLL_INTERVAL',
  'INVENTORY_REQUESTS_POLL_INTERVAL',
  'UPDATE_CHECK_CRON',
  'UPDATE_CHECK_TIMEZONE',
  'STORED_FILES_BACKFILL_INTERVAL',
];

/** All categories in the order of the page. Those of the add-ons are sorted by name. */
export function listBillingSettingCategories(
  definitions: readonly Pick<SettingDefinition, 'category' | 'group'>[],
): string[] {
  const addons = new Map<string, string>();

  for (const { category, group } of definitions) {
    if (category.startsWith(ADDON_SETTINGS_CATEGORY_PREFIX) && !addons.has(category)) {
      addons.set(category, group ?? category);
    }
  }

  const sorted = [...addons]
    .sort(([leftId, left], [rightId, right]) => left.localeCompare(right) || leftId.localeCompare(rightId))
    .map(([id]) => id);

  return BILLING_SETTINGS_CATEGORIES.flatMap((category) =>
    category === ADDON_SETTINGS_CATEGORIES_AFTER ? [category, ...sorted] : [category],
  );
}
