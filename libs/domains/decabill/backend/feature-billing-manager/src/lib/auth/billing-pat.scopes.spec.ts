import { parsePatScope } from '@forepath/identity/backend';

import { BILLING_PAT_SCOPES } from './billing-pat.scopes';

describe('BILLING_PAT_SCOPES', () => {
  const expectedScopes = [
    'catalog:read',
    'catalog:admin',
    'subscriptions:read',
    'subscriptions:write',
    'subscriptions:admin',
    'orders:read',
    'orders:write',
    'orders:admin',
    'cart:read',
    'cart:write',
    'invoices:read',
    'invoices:write',
    'invoices:admin',
    'customer_profile:read',
    'customer_profile:write',
    'customer_profile:admin',
    'supplier_profile:admin',
    'employee_profile:admin',
    'supplier_invoices:admin',
    'dns:read',
    'dns:write',
    'dns:admin',
    'nodes:read',
    'nodes:admin',
    'antivirus:read',
    'antivirus:write',
    'antivirus:admin',
    'system_updates:read',
    'system_updates:write',
    'system_updates:admin',
    'network:read',
    'network:write',
    'network:admin',
    'interconnect:read',
    'interconnect:write',
    'interconnect:admin',
    'applications:read',
    'applications:write',
    'applications:admin',
    'backups:read',
    'backups:write',
    'backups:admin',
    'domains:read',
    'domains:write',
    'domains:admin',
    'domain_contacts:read',
    'domain_contacts:write',
    'domain_contacts:admin',
    'usage:read',
    'usage:admin',
    'promotions:read',
    'promotions:write',
    'promotions:admin',
    'offers:read',
    'offers:write',
    'offers:admin',
    'references:read',
    'references:write',
    'references:admin',
    'cloud_accounts:read',
    'cloud_accounts:write',
    'cloud_accounts:admin',
    'documents:read',
    'documents:write',
    'documents:admin',
    'letters:admin',
    'dunning:admin',
    'collection:admin',
    'spooler:admin',
    'projects:read',
    'projects:admin',
    'milestones:read',
    'milestones:admin',
    'time_entries:read',
    'time_entries:admin',
    'tickets:read',
    'tickets:write',
    'tickets:admin',
    'attachments:read',
    'attachments:admin',
    'billing:admin',
    'settings:admin',
    'exchange_rates:admin',
    'action_center:admin',
    'notifications:read',
    'notifications:write',
    'files:admin',
    'datev:admin',
    'inventory:admin',
    'accounting_audit:admin',
    'accounting:admin',
    'cost_centers:admin',
    'vehicles:admin',
    'vehicle_trips:read',
    'vehicle_trips:admin',
    'vehicle_telematics:admin',
    'websocket:billing:read',
    'websocket:projects:read',
    'websocket:inventory:read',
    'users:admin',
    'webhooks:admin',
    'updates:admin',
    'mcp:write',
  ];

  it('has unique entries', () => {
    expect(new Set(BILLING_PAT_SCOPES).size).toBe(BILLING_PAT_SCOPES.length);
  });

  it('only contains <resource>:read|write|admin scopes', () => {
    expect(BILLING_PAT_SCOPES.filter((scope) => parsePatScope(scope) === undefined)).toEqual([]);
  });

  it('splits settings, rate changes and telematics ingest from their former broader scopes', () => {
    expect(BILLING_PAT_SCOPES).toEqual(
      expect.arrayContaining(['settings:admin', 'exchange_rates:admin', 'vehicle_telematics:admin']),
    );
  });

  it('matches the full billing PAT catalog', () => {
    expect(BILLING_PAT_SCOPES).toEqual(expectedScopes);
  });
});
