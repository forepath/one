import { PLATFORM_SCOPES } from '@decabill/platform-api';
import { IDENTITY_PAT_SCOPES } from '@forepath/identity/backend';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { ACCOUNTING_SCOPES } from './scopes/accounting.scopes';
import { ACTION_CENTER_SCOPES } from './scopes/action-center.scopes';
import { CATALOG_SCOPES } from './scopes/catalog.scopes';
import { CLOUD_ACCOUNTS_SCOPES } from './scopes/cloud-accounts.scopes';
import { COST_CENTERS_SCOPES } from './scopes/cost-centers.scopes';
import { DATEV_SCOPES } from './scopes/datev.scopes';
import { DNS_SCOPES } from './scopes/dns.scopes';
import { DOCUMENTS_SCOPES } from './scopes/documents.scopes';
import { DUNNING_SCOPES } from './scopes/dunning.scopes';
import { INVENTORY_SCOPES } from './scopes/inventory.scopes';
import { INVOICES_SCOPES } from './scopes/invoices.scopes';
import { LETTERS_SCOPES } from './scopes/letters.scopes';
import { NODE_AGENTS_SCOPES } from './scopes/node-agents.scopes';
import { NOTIFICATIONS_SCOPES } from './scopes/notifications.scopes';
import { OFFERS_SCOPES } from './scopes/offers.scopes';
import { ORDERS_SCOPES } from './scopes/orders.scopes';
import { PROFILES_SCOPES } from './scopes/profiles.scopes';
import { PROJECTS_SCOPES } from './scopes/projects.scopes';
import { PROMOTIONS_SCOPES } from './scopes/promotions.scopes';
import { REFERENCES_SCOPES } from './scopes/references.scopes';
import { SPOOLER_SCOPES } from './scopes/spooler.scopes';
import { SUBSCRIPTIONS_SCOPES } from './scopes/subscriptions.scopes';
import { SUPPLIER_INVOICES_SCOPES } from './scopes/supplier-invoices.scopes';
import { USAGE_SCOPES } from './scopes/usage.scopes';
import { VEHICLES_SCOPES } from './scopes/vehicles.scopes';
import { WEBSOCKET_SCOPES } from './scopes/websocket.scopes';

/**
 * Decabill PAT capability scopes (allowlist for create + JWT).
 * Every entry must be enforced via `@RequireScopes` (or equivalent) on machine routes.
 * One file per business area, each moves into the library of its area.
 *
 * Pattern: `<resource>:read` | `<resource>:write` (implies read) | `<resource>:admin` (implies write, admin-only).
 */
export const BILLING_PAT_SCOPES = [
  ...CATALOG_SCOPES,
  ...SUBSCRIPTIONS_SCOPES,
  ...ORDERS_SCOPES,
  ...INVOICES_SCOPES,
  ...PROFILES_SCOPES,
  ...SUPPLIER_INVOICES_SCOPES,
  ...DNS_SCOPES,
  ...NODE_AGENTS_SCOPES,
  ...USAGE_SCOPES,
  ...PROMOTIONS_SCOPES,
  ...OFFERS_SCOPES,
  ...REFERENCES_SCOPES,
  ...CLOUD_ACCOUNTS_SCOPES,
  ...DOCUMENTS_SCOPES,
  ...LETTERS_SCOPES,
  ...DUNNING_SCOPES,
  ...SPOOLER_SCOPES,
  ...PROJECTS_SCOPES,
  ...PLATFORM_SCOPES,
  ...ACTION_CENTER_SCOPES,
  ...NOTIFICATIONS_SCOPES,
  ...DATEV_SCOPES,
  ...INVENTORY_SCOPES,
  ...ACCOUNTING_SCOPES,
  ...COST_CENTERS_SCOPES,
  ...VEHICLES_SCOPES,
  ...WEBSOCKET_SCOPES,
  ...IDENTITY_PAT_SCOPES,
] as const;

/** All permissions that access tokens can have: those of Decabill itself and those of its contributors. */
export function billingPatScopes(registrations?: RegistrationSet): readonly string[] {
  return [...BILLING_PAT_SCOPES, ...(registrations?.scopes ?? [])];
}

export type BillingPatScope = (typeof BILLING_PAT_SCOPES)[number];
