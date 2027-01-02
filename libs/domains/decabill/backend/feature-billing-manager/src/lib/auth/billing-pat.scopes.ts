import { IDENTITY_PAT_SCOPES } from '@forepath/identity/backend';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

/**
 * Decabill PAT capability scopes (allowlist for create + JWT).
 * Every entry must be enforced via `@RequireScopes` (or equivalent) on machine routes.
 *
 * Pattern: `<resource>:read` | `<resource>:write` (implies read) | `<resource>:admin` (implies write, admin-only).
 */
export const BILLING_PAT_SCOPES = [
  // Orderable catalog: service plans/types, plan options, pricing preview; admin: catalog management
  'catalog:read',
  'catalog:admin',
  // Subscriptions, items, servers, containers, backorders, availability; admin: all subscriptions
  'subscriptions:read',
  'subscriptions:write',
  'subscriptions:admin',
  // Article orders (shop goods); write: order / cancel own orders; admin: all orders, confirm / decline
  'orders:read',
  'orders:write',
  'orders:admin',
  // Own shopping cart (articles and configured plans); write: change it and check out (checkout also needs
  // orders:write for articles / subscriptions:write for plans)
  'cart:read',
  'cart:write',
  // Invoices; write: pay; admin: issue/void/manual invoices, send (email, spooled) and mark as sent
  'invoices:read',
  'invoices:write',
  'invoices:admin',
  'customer_profile:read',
  'customer_profile:write',
  'customer_profile:admin',
  'supplier_profile:admin',
  // Employee profiles of admin / manager accounts: the caller's own profile (admins and managers) and, for the
  // admin role only, managing all of them (Employees page; managers are excluded even with this scope)
  'employee_profile:admin',
  'supplier_invoices:admin',
  // Usage summaries; admin: record usage, meter entries
  // DNS: read = zones and records of the caller's services (DNS Manager add-on), write = their records,
  // claimed subdomains and own domains, admin = zone administration and every service's DNS
  'dns:read',
  'dns:write',
  'dns:admin',
  // Node agents: read = agent status and action history of the caller's services (no script output), admin = every
  // agent, script output, install / update / probe / revoke
  'nodes:read',
  'nodes:admin',
  // Host management add-ons (Network Manager): read = status and rules of the caller's services, write = their
  // firewall and network changes, admin = every service.
  'network:read',
  'network:write',
  'network:admin',
  // Interconnect (private networks across servers): read = own networks, members, links, policy, peerings and the
  // service tab, write = change them (join servers, external devices, routing, peering invitations), admin = every
  // customer's networks and services
  'interconnect:read',
  'interconnect:write',
  'interconnect:admin',
  // Application Store: read = catalog, own installations and their status, write = install, change, update and remove
  // applications (and reveal their generated secrets), admin = template repositories and every customer's installations
  'applications:read',
  'applications:write',
  'applications:admin',
  // Backups: read = targets (never their credentials), plans, backups and restores, write = change them, back up now,
  // restore and download the recovery kit (with account confirmation), admin = every customer's backups
  'backups:read',
  'backups:write',
  'backups:admin',
  // Alerts: read = alerts, channels (addresses shortened, never their secrets), presets and history, write = change
  // them and send test messages, admin = alerts of every customer and presets for everyone
  'alerts:read',
  'alerts:write',
  'alerts:admin',
  // Domains: read = own domains, availability and endings, write = change settings (nameservers, lock, DNSSEC,
  // contacts of a domain), renew and retry; the transfer code is only shown in a signed-in session. Admin = domains of
  // every customer
  'domains:read',
  'domains:write',
  'domains:admin',
  // Domain contacts: personal data of domain owners. Admin = contacts of every customer
  'domain_contacts:read',
  'domain_contacts:write',
  'domain_contacts:admin',
  'usage:read',
  'usage:admin',
  // Promotions; write: redeem; admin: manage promotions
  'promotions:read',
  'promotions:write',
  'promotions:admin',
  // Offers; admin: create, archive, send (email, spooled), mark as sent, record answers
  'offers:read',
  'offers:write',
  'offers:admin',
  // Customer references ("your reference": purchase order, contract, project, buyer reference) and their documents
  // (signed purchase orders); write: register / change own references and upload documents; admin: every customer's
  'references:read',
  'references:write',
  'references:admin',
  // Customer cloud accounts (own provider credentials for "bring your own cloud" plans): read: own accounts and the
  // account choices of orders; write: add / change / verify / delete own accounts (credentials are write-only);
  // admin: every customer's accounts (read, verify, deactivate; never the credentials)
  'cloud_accounts:read',
  'cloud_accounts:write',
  'cloud_accounts:admin',
  // Documents and e-signatures: read: own documents (signer, copy recipient, shared or linked); write: sign / decline
  // own documents; admin: create, send and void documents, templates, building blocks and signing keys
  'documents:read',
  'documents:write',
  'documents:admin',
  // Physical letters through the postal provider (costs money): required in addition to invoices:admin / offers:admin
  // for the send-letter actions
  'letters:admin',
  // Dunning (admin-only): levels, cases and proposals, issue / send / mark notices, pause, waive charges, exclude
  // customers. Sending a notice as a letter additionally needs letters:admin.
  'dunning:admin',
  // Collection handover (admin-only; transfers debtor data to an agency): hand over, payouts, close, case files
  'collection:admin',
  // Spooler (background printouts and sends): list jobs, download their files, retry and cancel; also required in
  // addition to the domain scope to spool printouts (labels, inventory documents, effort reports)
  'spooler:admin',
  // Projects; admin: project management, effort reports, billing time
  'projects:read',
  'projects:admin',
  // Project milestones / time entries / tickets / ticket attachments; writes (except comments) are admin-only
  'milestones:read',
  'milestones:admin',
  'time_entries:read',
  'time_entries:admin',
  'tickets:read',
  'tickets:write',
  'tickets:admin',
  'attachments:read',
  'attachments:admin',
  // Billing operations: summary, capabilities, tax preview, bill-now, statistics; reading exchange rates
  'billing:admin',
  // Tenant / global settings (issuer, accounting, DATEV, document branding / terms / notes, numbering, ...);
  // admin-only role even for interactive users (managers cannot change settings)
  'settings:admin',
  // Changing exchange rates (manual rates, ECB fetch); rates apply to every tenant. Reading stays with billing:admin /
  // accounting_audit:admin.
  'exchange_rates:admin',
  // Action center (to-dos of the tenant): read the view, silence / lift silences (admins and managers)
  'action_center:admin',
  // Own notification history (stored server events of the account, every role): read = list, write = mark read,
  // remove and clear
  'notifications:read',
  'notifications:write',
  // Quick search over all kinds of records; finds only kinds whose list scope the token also has
  'search:read',
  // Stored billing documents of all domains (admin file manager): invoices, offers, notices, fleet and project files
  'files:admin',
  'datev:admin',
  // Inventory: warehouses, compartments, articles, stock movements and withdrawal requests (admin-only)
  'inventory:admin',
  // Accounting is admin-only (role-gated). Two resources keep a read-only token possible:
  // accounting_audit = read journal, ledgers, reports, statements, VAT returns, exports (auditors / tax advisors);
  // accounting = write: postings, imports, reconciliation, closing, charts and settings.
  'accounting_audit:admin',
  'accounting:admin',
  // Cost accounting (internal controlling): cost centers, assignments, budgets, journal, allocations, statistics
  'cost_centers:admin',
  // Fleet: vehicles, fuel / charging, maintenance, licence checks, accidents and their files, statistics
  'vehicles:admin',
  // Fleet logbook: trips, revisions, tracks, GPX import, logbook PDF, geocoding; read = business trips of the
  // caller's own projects (customers)
  'vehicle_trips:read',
  'vehicle_trips:admin',
  // Telematics ingest only (positions and odometer readings): for telematics tokens that need nothing else
  'vehicle_telematics:admin',
  // WebSockets (connect + subscribe). Events stay capped by the domain scopes above (see billing-websocket.scopes.ts).
  'websocket:billing:read',
  'websocket:projects:read',
  'websocket:inventory:read',
  'websocket:live:read',
  ...IDENTITY_PAT_SCOPES,
] as const;

/** All permissions that access tokens can have: those of Decabill itself and those of its contributors. */
export function billingPatScopes(registrations?: RegistrationSet): readonly string[] {
  return [...BILLING_PAT_SCOPES, ...(registrations?.scopes ?? [])];
}

export type BillingPatScope = (typeof BILLING_PAT_SCOPES)[number];
