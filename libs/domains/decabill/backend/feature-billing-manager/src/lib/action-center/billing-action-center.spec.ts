import {
  PlatformEmailDeliveryActionSource,
  PlatformWebhooksActionSource,
  runWithTenantId,
} from '@forepath/shared/backend';
import type { ActionCenterSource } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';

import {
  AdminActionCenterController,
  resolveBillingActionCenterViewer,
} from '../controllers/admin-action-center.controller';

import { BillingActionCenterGateway } from './billing-action-center.gateway';
import { BillingActionCenterRegistrar } from './billing-action-center.registrar';
import { BillingCostCentersActionSource } from './billing-cost-centers.action-source';
import { BillingDeliveryActionSource } from './billing-delivery.action-source';
import { BillingDocumentsActionSource } from './billing-documents.action-source';
import { BillingDomainsActionSource } from './billing-domains.action-source';
import { BillingDunningActionSource } from './billing-dunning.action-source';
import { BillingOperationsActionSource } from './billing-operations.action-source';
import { BillingPartnersActionSource } from './billing-partners.action-source';
import { BillingServicesActionSource } from './billing-services.action-source';
import { BillingSetupActionSource } from './billing-setup.action-source';
import { BillingSignaturesActionSource } from './billing-signatures.action-source';
import { BillingVehiclesActionSource } from './billing-vehicles.action-source';
import { DECABILL_ACTION_TYPES } from './decabill-action-center.types';

type Captured = { sql: string; params: unknown[] };

function recordingRunner(rows: (sql: string) => unknown[] = () => []) {
  const captured: Captured[] = [];

  return {
    captured,
    runner: {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        captured.push({ sql, params });

        return rows(sql);
      }),
    },
  };
}

/** Highest `$n` placeholder of a statement. */
function maxPlaceholder(sql: string): number {
  return Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1])));
}

const context = { scopeKey: 'tenant-a', itemLimit: 200, now: new Date('2026-11-24T10:00:00Z') };

function setupSource(
  runner: unknown,
  overrides: {
    accounting?: boolean;
    missing?: string[];
    datev?: boolean;
    datevConfig?: unknown;
    global?: boolean;
    booksCurrency?: unknown;
  } = {},
) {
  return new BillingSetupActionSource(
    runner as never,
    {
      getMissingCorePrerequisites: () => overrides.missing ?? [],
      isEnabled: () => overrides.accounting ?? false,
      getConfig: () => ({ startDate: '2026-01-01' }),
    } as never,
    {
      isEnabled: () => overrides.datev ?? false,
      resolveForTenant: () => ('datevConfig' in overrides ? overrides.datevConfig : {}),
    } as never,
    { isGlobalViewsAllowedForTenant: () => overrides.global ?? false } as never,
    overrides.booksCurrency as never,
  );
}

describe('Decabill action center sources', () => {
  it('pass exactly the bind values every statement references, always bound to the tenant', async () => {
    const { captured, runner } = recordingRunner();
    const sources: ActionCenterSource[] = [
      new BillingDocumentsActionSource(runner as never),
      new BillingPartnersActionSource(runner as never),
      new BillingOperationsActionSource(runner as never),
      new BillingDeliveryActionSource(runner as never),
      new BillingDunningActionSource(runner as never),
      new BillingCostCentersActionSource(runner as never),
      new BillingVehiclesActionSource(runner as never),
      new BillingSignaturesActionSource(runner as never),
      new BillingServicesActionSource(runner as never),
      new BillingDomainsActionSource(runner as never),
      setupSource(runner, { accounting: true, datev: true, global: true }),
      new PlatformWebhooksActionSource(runner),
      new PlatformEmailDeliveryActionSource(runner),
    ];

    for (const source of sources) {
      await source.collect(context);
    }

    expect(captured.length).toBeGreaterThan(25);

    for (const { sql, params } of captured) {
      // Postgres rejects both missing and unused bind values.
      expect({ sql: sql.slice(0, 80), count: params.length }).toEqual({
        sql: sql.slice(0, 80),
        count: maxPlaceholder(sql),
      });

      // Tenant scoping: every statement binds the tenant, except the entity-wide VAT returns (global tenants only).
      if (!sql.includes('billing_accounting_vat_returns')) {
        expect(params[0]).toBe('tenant-a');
      }
    }
  });

  it('declare only Decabill types and cover the whole catalog', () => {
    const { runner } = recordingRunner();
    const declared = [
      new BillingDocumentsActionSource(runner as never),
      new BillingPartnersActionSource(runner as never),
      new BillingOperationsActionSource(runner as never),
      new BillingDeliveryActionSource(runner as never),
      new BillingDunningActionSource(runner as never),
      new BillingCostCentersActionSource(runner as never),
      new BillingVehiclesActionSource(runner as never),
      new BillingSignaturesActionSource(runner as never),
      new BillingServicesActionSource(runner as never),
      new BillingDomainsActionSource(runner as never),
      setupSource(runner),
    ].flatMap((source) => source.types);

    expect([...declared].sort()).toEqual([...Object.values(DECABILL_ACTION_TYPES)].sort());
  });

  it('lists services with open threats, a stopped scanner, old signatures, a pending reboot or security updates', async () => {
    const row = (id: string, count: number | null) => ({
      id,
      subscription_id: 'sub-1',
      number: 'SUB-1',
      label: 'web-1',
      customer: 'ACME',
      count,
      at: new Date('2026-12-22T08:00:00Z'),
      total: '1',
    });
    const { runner, captured } = recordingRunner((sql) =>
      sql.includes('jsonb_array_elements')
        ? [row('item-1', 3)]
        : sql.includes('security_count > 0')
          ? [row('item-2', 4)]
          : sql.includes('reboot_required')
            ? [row('item-3', null)]
            : [],
    );
    const groups = await new BillingServicesActionSource(runner as never).collect(context);

    expect(groups.map((group) => [group.type, group.severity, group.category, group.total])).toEqual([
      ['decabill.services.antivirus_threats', 'danger', 'subscriptions', 1],
      ['decabill.services.reboot_required', 'warning', 'subscriptions', 1],
      ['decabill.services.security_updates_pending', 'warning', 'subscriptions', 1],
    ]);
    expect(groups[0].items[0]).toEqual({
      id: 'item-1',
      occurredAt: '2026-12-22T08:00:00.000Z',
      params: {
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        number: 'SUB-1',
        label: 'web-1',
        customer: 'ACME',
        count: 3,
      },
    });
    expect(groups[1].items[0].params).not.toHaveProperty('count');

    // Only services of live subscriptions with the active add-on count; superseded findings never do.
    const threats = captured.find(({ sql }) => sql.includes('jsonb_array_elements'))?.sql ?? '';

    expect(threats).toContain("ad.module_key = 'antivirus'");
    expect(threats).toContain("later.paths = '[]'::jsonb");
    expect(captured.find(({ sql }) => sql.includes('daemon_expected = true'))?.sql).toContain('daemon_active = false');
    expect(captured.find(({ sql }) => sql.includes('reboot_required'))?.sql).toContain(
      "ad.module_key = 'update-manager'",
    );
  });

  it('lists servers with Interconnect links that are down (either end, active add-on only)', async () => {
    const { runner, captured } = recordingRunner((sql) =>
      sql.includes('billing_interconnect_links')
        ? [
            {
              id: 'item-4',
              subscription_id: 'sub-4',
              number: 'SUB-4',
              label: 'db-1',
              customer: 'ACME',
              count: '2',
              at: new Date('2026-12-22T09:00:00Z'),
              total: '1',
            },
          ]
        : [],
    );
    const groups = await new BillingServicesActionSource(runner as never).collect(context);

    expect(groups.map((group) => [group.type, group.severity, group.category, group.total])).toEqual([
      ['decabill.services.interconnect_link_down', 'warning', 'subscriptions', 1],
    ]);
    expect(groups[0].items[0].params).toEqual({
      subscriptionId: 'sub-4',
      itemId: 'item-4',
      number: 'SUB-4',
      label: 'db-1',
      customer: 'ACME',
      count: 2,
    });

    const sql = captured.find((entry) => entry.sql.includes('billing_interconnect_links'))?.sql ?? '';

    expect(sql).toContain("l.status = 'down'");
    expect(sql).toContain('m.id = l.member_a_id OR m.id = l.member_b_id');
    expect(sql).toContain("ad.module_key = 'interconnect'");
  });

  it('lists services with failing Application Store installations (active add-on only)', async () => {
    const { runner, captured } = recordingRunner((sql) =>
      sql.includes('billing_app_store_installations')
        ? [
            {
              id: 'item-5',
              subscription_id: 'sub-5',
              number: 'SUB-5',
              label: 'apps-1',
              customer: 'ACME',
              count: '1',
              at: new Date('2026-12-23T09:00:00Z'),
              total: '1',
            },
          ]
        : [],
    );
    const groups = await new BillingServicesActionSource(runner as never).collect(context);

    expect(groups.map((group) => [group.type, group.severity, group.total])).toEqual([
      ['decabill.services.app_installations_failing', 'warning', 1],
    ]);

    const sql = captured.find((entry) => entry.sql.includes('billing_app_store_installations'))?.sql ?? '';

    expect(sql).toContain("i.status IN ('failed', 'degraded', 'stopped')");
    expect(sql).toContain("ad.module_key = 'application-store'");
  });

  it.each([
    ["r.status = 'failed'", 'decabill.services.backups_failed', 'danger'],
    ['overdue_notified_at IS NOT NULL', 'decabill.services.backups_overdue', 'warning'],
    ['FROM billing_backup_targets', 'decabill.services.backups_no_target', 'warning'],
  ])('lists services whose backups need attention (%s)', async (marker, type, severity) => {
    const row = { id: 'item-6', subscription_id: 'sub-6', number: 'SUB-6', label: 'web-1', customer: 'ACME' };
    const { runner, captured } = recordingRunner((sql) =>
      sql.includes('billing_backup_plans') && sql.includes(marker)
        ? [{ ...row, count: '1', at: new Date('2026-12-28T09:00:00Z'), total: '1' }]
        : [],
    );
    const groups = await new BillingServicesActionSource(runner as never).collect(context);

    expect(groups.map((group) => [group.type, group.severity, group.total])).toEqual([[type, severity, 1]]);
    expect(captured.find((entry) => entry.sql.includes(marker))?.sql).toContain("ad.module_key = 'backup-manager'");
  });

  it('lists services with critical alerts only', async () => {
    const row = { id: 'item-7', subscription_id: 'sub-7', number: 'SUB-7', label: 'web-2', customer: 'ACME' };
    const { runner, captured } = recordingRunner((sql) =>
      sql.includes('FROM billing_alert_incidents')
        ? [{ ...row, count: '2', at: new Date('2026-12-28T09:00:00Z'), total: '1' }]
        : [],
    );
    const groups = await new BillingServicesActionSource(runner as never).collect(context);
    const sql = captured.find((entry) => entry.sql.includes('FROM billing_alert_incidents'))?.sql;

    expect(groups.map((group) => [group.type, group.severity])).toEqual([
      ['decabill.services.alerts_active', 'danger'],
    ]);
    expect(sql).toContain("i.status = 'firing' AND i.severity = 'danger'");
    expect(sql).toContain("ad.module_key = 'alert-manager'");
  });

  it('lists failed spool jobs and letters that need attention', async () => {
    const { runner } = recordingRunner((sql) =>
      sql.includes('billing_spool_jobs')
        ? [
            {
              id: 'job-1',
              title: 'Labels',
              kind: 'print.inventory_labels',
              error: 'x'.repeat(400),
              at: new Date(),
              total: '1',
            },
          ]
        : [
            {
              id: 'l-1',
              document_type: 'invoice',
              document_id: 'inv-1',
              number: 'R-1',
              status: 'undeliverable',
              reason: 'Moved away',
              at: new Date(),
              total: '1',
            },
          ],
    );
    const groups = await new BillingDeliveryActionSource(runner as never).collect(context);

    expect(groups.map((group) => group.type)).toEqual(['decabill.spooler.failed', 'decabill.letters.attention']);
    expect(groups[0].items?.[0].params).toEqual(expect.objectContaining({ title: 'Labels', error: 'x'.repeat(200) }));
    expect(groups[1].items?.[0].params).toEqual(
      expect.objectContaining({ documentId: 'inv-1', status: 'undeliverable', reason: 'Moved away' }),
    );
  });

  it('lists staff accounts without a complete employee profile, for admins only', async () => {
    const { runner, captured } = recordingRunner((sql) =>
      sql.includes('billing_employee_profiles')
        ? [
            {
              user_id: 'u-mgr',
              id: null,
              number: null,
              name: null,
              email: 'mgr@example.com',
              at: new Date('2026-11-20T00:00:00Z'),
              total: '2',
            },
            {
              user_id: 'u-adm',
              id: 'ep-1',
              number: 'EMP-000001',
              name: 'Ada Admin',
              email: 'ada@example.com',
              at: new Date('2026-11-19T00:00:00Z'),
              total: '2',
            },
          ]
        : [],
    );
    const groups = await new BillingPartnersActionSource(runner as never).collect(context);
    const statement = captured.find((entry) => entry.sql.includes('billing_employee_profiles'));

    expect(statement?.sql).toContain("u.role IN ('admin', 'manager')");
    expect(statement?.params).toEqual(['tenant-a', 200]);
    expect(groups).toEqual([
      expect.objectContaining({
        type: DECABILL_ACTION_TYPES.employeesIncomplete,
        category: 'employees',
        audience: 'admin',
        total: 2,
        items: [
          expect.objectContaining({
            id: 'user:u-mgr',
            params: { number: null, name: 'mgr@example.com', email: 'mgr@example.com', missing: true },
          }),
          expect.objectContaining({
            id: 'ep-1',
            params: { number: 'EMP-000001', name: 'Ada Admin', email: 'ada@example.com', missing: false },
          }),
        ],
      }),
    ]);
  });

  it('lists employee signatures (restricted to the signer), expiring and declined documents', async () => {
    const { captured, runner } = recordingRunner((sql) =>
      sql.includes('billing_document_parties')
        ? [
            {
              id: 'party-1',
              document_id: 'doc-1',
              number: 'DOC-2026-00001',
              title: 'NDA',
              signer_user_id: 'u-7',
              at: new Date('2026-11-20T10:00:00Z'),
              expires_at: new Date('2026-12-20T10:00:00Z'),
              total: '3',
            },
          ]
        : sql.includes("d.status = 'declined'")
          ? [{ id: 'doc-2', document_id: 'doc-2', number: 'DOC-2026-00002', title: 'Lease', at: null, total: '1' }]
          : [],
    );
    const groups = await new BillingSignaturesActionSource(runner as never).collect(context);

    expect(groups.map((group) => [group.type, group.category, group.total])).toEqual([
      ['decabill.documents.awaiting_signature', 'documents', 3],
      ['decabill.documents.declined', 'documents', 1],
    ]);
    expect(groups[0].items[0]).toEqual({
      id: 'party-1',
      occurredAt: '2026-11-20T10:00:00.000Z',
      params: {
        documentId: 'doc-1',
        number: 'DOC-2026-00001',
        title: 'NDA',
        expiresAt: '2026-12-20T10:00:00.000Z',
        signerUserId: 'u-7',
      },
    });
    expect(captured.find(({ sql }) => sql.includes('expires_at <= $4'))?.params).toEqual([
      'tenant-a',
      200,
      context.now,
      new Date('2026-11-27T10:00:00Z'),
    ]);
  });

  it('maps document rows to items', async () => {
    const { runner } = recordingRunner((sql) =>
      sql.includes('d.sent_at IS NULL') && sql.includes('billing_invoices')
        ? [
            {
              id: 'inv-1',
              number: 'R-1',
              customer: 'ACME',
              total_gross: '119.00',
              balance_due: '119.00',
              currency: 'EUR',
              due_date: '2026-12-01',
              at: new Date('2026-11-20T00:00:00Z'),
              total: '7',
            },
          ]
        : [],
    );
    const groups = await new BillingDocumentsActionSource(runner as never).collect(context);

    expect(groups).toEqual([
      expect.objectContaining({
        type: DECABILL_ACTION_TYPES.invoicesUnsent,
        total: 7,
        items: [
          {
            id: 'inv-1',
            occurredAt: '2026-11-20T00:00:00.000Z',
            params: {
              number: 'R-1',
              customer: 'ACME',
              totalGross: '119.00',
              balanceDue: '119.00',
              currency: 'EUR',
              dueDate: '2026-12-01',
            },
          },
        ],
      }),
    ]);
  });

  describe('setup and feature gating', () => {
    const env = process.env;

    beforeEach(() => {
      process.env = { ...env };

      for (const key of Object.keys(process.env).filter(
        (name) => name.startsWith('BILLING_ISSUER_') || name === 'BILLING_ACCOUNTING_ENABLED',
      )) {
        delete process.env[key];
      }
    });
    afterEach(() => (process.env = env));

    it('suggests the issuer setup (admins only) and skips disabled features', async () => {
      const { captured, runner } = recordingRunner((sql) =>
        sql.includes('COUNT(*) AS count') ? [{ count: '3' }] : [],
      );
      const groups = await setupSource(runner).collect(context);

      expect(groups.map((group) => [group.type, group.audience])).toEqual([
        [DECABILL_ACTION_TYPES.setupIssuer, 'admin'],
        [DECABILL_ACTION_TYPES.setupIssuerDetails, 'admin'],
      ]);
      expect(captured.some(({ sql }) => sql.includes('billing_accounting'))).toBe(false);
      expect(captured.some(({ sql }) => sql.includes('billing_datev_exports'))).toBe(false);
    });

    it('reports accounting prerequisites, DATEV config and the first customer', async () => {
      process.env['BILLING_ACCOUNTING_ENABLED'] = 'true';
      Object.assign(process.env, {
        BILLING_ISSUER_NAME: 'Forepath',
        BILLING_ISSUER_VAT_ID: 'DE1',
        BILLING_ISSUER_ADDRESS_LINE1: 'Street 1',
        BILLING_ISSUER_POSTAL_CODE: '1',
        BILLING_ISSUER_CITY: 'City',
        BILLING_ISSUER_EMAIL: 'a@b.c',
        BILLING_ISSUER_IBAN: 'DE00',
        BILLING_ISSUER_BIC: 'X',
      });

      const { runner } = recordingRunner((sql) => (sql.includes('COUNT(*) AS count') ? [{ count: '0' }] : []));
      const groups = await setupSource(runner, {
        missing: ['BILLING_ACCOUNTING_ENABLED', 'BILLING_ISSUER_COUNTRY'],
        datev: true,
        datevConfig: null,
      }).collect(context);

      expect(groups.map((group) => group.type)).toEqual([
        DECABILL_ACTION_TYPES.setupAccounting,
        DECABILL_ACTION_TYPES.setupDatev,
        DECABILL_ACTION_TYPES.setupFirstCustomer,
      ]);
      expect(groups[0].params).toEqual({ missing: 'BILLING_ISSUER_COUNTRY' });
    });

    it('flags tenants of the books with different functional currencies (other tenant ids only for global views)', async () => {
      const split = {
        state: () => ({
          consistent: false,
          groups: [
            { currency: 'EUR', tenantIds: ['default', 'tenant-a'] },
            { currency: 'USD', tenantIds: ['tenant-b'] },
          ],
        }),
      };
      const typeOf = DECABILL_ACTION_TYPES.setupAccountingCurrency;
      const tenantView = await setupSource(recordingRunner().runner, {
        accounting: true,
        booksCurrency: split,
      }).collect(context);

      expect(tenantView.find((group) => group.type === typeOf)).toEqual(
        expect.objectContaining({
          category: 'setup',
          severity: 'danger',
          audience: 'admin',
          params: { currencies: 'EUR, USD' },
        }),
      );

      const globalView = await setupSource(recordingRunner().runner, {
        accounting: true,
        global: true,
        booksCurrency: split,
      }).collect(context);

      expect(globalView.find((group) => group.type === typeOf)?.params).toEqual({
        currencies: 'EUR (default, tenant-a), USD (tenant-b)',
      });

      const consistent = {
        state: () => ({ consistent: true, groups: [{ currency: 'EUR', tenantIds: ['tenant-a'] }] }),
      };

      expect(
        (
          await setupSource(recordingRunner().runner, { accounting: true, booksCurrency: consistent }).collect(context)
        ).some((group) => group.type === typeOf),
      ).toBe(false);
      // Not part of the books (accounting disabled): no item.
      expect(
        (await setupSource(recordingRunner().runner, { booksCurrency: split }).collect(context)).some(
          (group) => group.type === typeOf,
        ),
      ).toBe(false);
    });

    it('limits entity-wide accounting records to tenants with global views', async () => {
      const tenantOnly = recordingRunner();

      await setupSource(tenantOnly.runner, { accounting: true }).collect(context);
      expect(tenantOnly.captured.some(({ sql }) => sql.includes('billing_accounting_vat_returns'))).toBe(false);
      expect(
        tenantOnly.captured.find(({ sql }) => sql.includes('billing_accounting_posting_issues'))?.sql,
      ).not.toContain('tenant_id IS NULL');

      const global = recordingRunner();

      await setupSource(global.runner, { accounting: true, global: true }).collect(context);
      expect(global.captured.some(({ sql }) => sql.includes('billing_accounting_vat_returns'))).toBe(true);
      expect(global.captured.find(({ sql }) => sql.includes('billing_accounting_posting_issues'))?.sql).toContain(
        'tenant_id IS NULL',
      );
    });
  });
});

describe('AdminActionCenterController (Decabill)', () => {
  const request = (user: Record<string, unknown> | undefined, extra: Record<string, unknown> = {}) =>
    ({ user, ...extra }) as never;

  it('resolves admins and managers of the request tenant', () => {
    expect(
      runWithTenantId('tenant-a', () => resolveBillingActionCenterViewer(request({ id: 'u-1', roles: ['manager'] }))),
    ).toEqual({
      userId: 'u-1',
      role: 'manager',
      scopeKey: 'tenant-a',
      restriction: { param: 'signerUserId', values: ['u-1'] },
    });
  });

  it('accepts personal access tokens of admins (scope enforced by the PAT guard)', () => {
    expect(
      runWithTenantId('tenant-a', () =>
        resolveBillingActionCenterViewer(
          request({ id: 'u-1', roles: ['admin'], amr: ['pat'], scopes: ['action_center:admin'] }),
        ),
      ),
    ).toEqual({
      userId: 'u-1',
      role: 'admin',
      scopeKey: 'tenant-a',
      restriction: { param: 'signerUserId', values: ['u-1'] },
      groupFilter: expect.any(Function),
    });
  });

  it.each([
    ['regular users', request({ id: 'u-1', roles: ['user'] })],
    ['the static credential', request(undefined, { apiKeyAuthenticated: true })],
    ['anonymous requests', request(undefined)],
  ])('rejects %s', (_label, req) => {
    expect(() => resolveBillingActionCenterViewer(req)).toThrow(ForbiddenException);
  });

  it('limits personal access tokens to the groups of their domain scopes', () => {
    const viewer = runWithTenantId('tenant-a', () =>
      resolveBillingActionCenterViewer(
        request({ id: 'u-1', roles: ['admin'], amr: ['pat'], scopes: ['action_center:admin', 'invoices:admin'] }),
      ),
    );

    expect(viewer.groupFilter?.('decabill.invoices.unsent', 'receivables')).toBe(true);
    expect(viewer.groupFilter?.('decabill.accounting.bank_unmatched', 'accounting')).toBe(false);
    expect(viewer.groupFilter?.('decabill.datev.export_failed', 'accounting')).toBe(false);
    expect(viewer.groupFilter?.('platform.webhooks.failing', 'platform')).toBe(false);
    expect(viewer.groupFilter?.('decabill.employees.incomplete', 'employees')).toBe(false);
  });

  it('gives console sessions every group (no filter)', () => {
    const viewer = runWithTenantId('tenant-a', () =>
      resolveBillingActionCenterViewer(request({ id: 'u-1', roles: ['admin'], amr: ['pwd'] })),
    );

    expect(viewer.groupFilter).toBeUndefined();
  });

  it('delegates to the action center with the resolved viewer', async () => {
    const actionCenter = {
      getView: jest.fn().mockResolvedValue('view'),
      silence: jest.fn().mockResolvedValue('view'),
      unsilence: jest.fn().mockResolvedValue('view'),
    };
    const controller = new AdminActionCenterController(actionCenter as never);
    const req = request({ id: 'u-1', roles: ['admin'] });

    await runWithTenantId('tenant-a', async () => {
      await controller.getView(req);
      await controller.createSilence(req, { itemType: 'decabill.invoices.unsent', audience: 'everyone' });
      await controller.removeSilence(req, 's-1');
    });

    const viewer = {
      userId: 'u-1',
      role: 'admin',
      scopeKey: 'tenant-a',
      restriction: { param: 'signerUserId', values: ['u-1'] },
    };

    expect(actionCenter.getView).toHaveBeenCalledWith(viewer);
    expect(actionCenter.silence).toHaveBeenCalledWith(viewer, {
      itemType: 'decabill.invoices.unsent',
      audience: 'everyone',
    });
    expect(actionCenter.unsilence).toHaveBeenCalledWith(viewer, 's-1');
  });
});

describe('BillingActionCenterGateway', () => {
  function setup(userInfo: unknown, user: unknown) {
    const socketAuthService = { validateAndGetUser: jest.fn().mockResolvedValue(userInfo) };
    const usersRepository = { findByIdForTenant: jest.fn().mockResolvedValue(user) };
    const gateway = new BillingActionCenterGateway({} as never, socketAuthService as never, usersRepository as never);
    const socket = {
      handshake: { headers: { authorization: 'Bearer t', 'x-tenant': 'default' }, auth: {} },
      request: { socket: {} },
    };
    const authenticate = () =>
      (gateway as unknown as { authenticate: (s: unknown) => Promise<unknown> }).authenticate(socket);

    return { authenticate, socketAuthService, usersRepository };
  }

  const interactive = { userId: 'u-1', userRole: 'admin', isApiKeyAuth: false, amr: ['pwd'] };

  it('accepts interactive admins / managers with their current role from the users table', async () => {
    const { authenticate, socketAuthService, usersRepository } = setup(interactive, {
      id: 'u-1',
      role: 'manager',
      lockedAt: null,
    });
    const result = (await authenticate()) as { viewer: unknown; revalidate: () => Promise<unknown> };

    expect(result.viewer).toEqual({
      userId: 'u-1',
      role: 'manager',
      scopeKey: 'default',
      restriction: { param: 'signerUserId', values: ['u-1'] },
    });
    // Machine tokens are rejected by the auth service itself: no `websocket` option.
    expect(socketAuthService.validateAndGetUser).toHaveBeenCalledWith('Bearer t', 'default', { transportSocket: {} });
    expect(usersRepository.findByIdForTenant).toHaveBeenCalledWith('u-1', 'default');

    usersRepository.findByIdForTenant.mockResolvedValueOnce({ id: 'u-1', role: 'user', lockedAt: null });
    expect(await result.revalidate()).toBeNull();
  });

  it.each([
    ['invalid tokens', null, { role: 'admin' }],
    ['the static credential', { isApiKeyAuth: true }, { role: 'admin' }],
    ['machine tokens', { ...interactive, amr: ['pat'] }, { role: 'admin' }],
    ['regular users', interactive, { role: 'user', lockedAt: null }],
    ['locked users', interactive, { role: 'admin', lockedAt: new Date() }],
    ['users of another tenant', interactive, null],
  ])('rejects %s', async (_label, userInfo, user) => {
    expect(await setup(userInfo, user).authenticate()).toBeNull();
  });
});

describe('BillingActionCenterRegistrar', () => {
  it('registers the sources, signals published events and publishes silence changes as webhooks', () => {
    const registry = { register: jest.fn() };
    let silenceListener: ((change: unknown) => void) | undefined;
    let publishListener: ((type: string, scope: string) => void) | undefined;
    const claims = new Set<string>();
    const actionCenter = {
      claimWiring: jest.fn((key: string) => (claims.has(key) ? false : (claims.add(key), true))),
      signalChange: jest.fn(),
      onSilenceChange: jest.fn((listener) => ((silenceListener = listener), () => undefined)),
    };
    const publisher = {
      publish: jest.fn(),
      addListener: jest.fn((listener) => ((publishListener = listener), () => undefined)),
    };
    let stateListener: ((scopeKey: string) => void) | undefined;
    const sink = { onStateChange: jest.fn((listener) => ((stateListener = listener), () => undefined)) };
    const registrar = new BillingActionCenterRegistrar(
      registry as never,
      actionCenter as never,
      publisher as never,
      {} as never,
      { getStatusSummary: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      undefined,
      sink as never,
    );

    registrar.onModuleInit();
    // A second instance of the billing module (app + queue module) must not wire twice.
    registrar.onModuleInit();

    expect(registry.register).toHaveBeenCalledTimes(1);
    expect(publisher.addListener).toHaveBeenCalledTimes(1);
    expect(registry.register.mock.calls[0]).toHaveLength(9);
    expect(sink.onStateChange).toHaveBeenCalledTimes(1);
    stateListener?.('tenant-b');
    expect(actionCenter.signalChange).toHaveBeenCalledWith('tenant-b');
    publishListener?.('invoice.issued', 'tenant-a');
    expect(actionCenter.signalChange).toHaveBeenCalledWith('tenant-a');

    // Personal silences stay private: no webhook.
    silenceListener?.({
      change: 'created',
      actor: { userId: 'u-1' },
      silence: { id: 's-0', itemType: 'decabill.invoices.unsent', itemId: null, audience: 'self', until: null },
    });
    expect(publisher.publish).not.toHaveBeenCalled();

    silenceListener?.({
      change: 'removed',
      actor: { userId: 'u-1' },
      silence: { id: 's-1', itemType: 'decabill.invoices.unsent', itemId: 'inv-1', audience: 'everyone', until: null },
    });
    expect(publisher.publish).toHaveBeenCalledWith('action_center.silence.removed', {
      silenceId: 's-1',
      itemType: 'decabill.invoices.unsent',
      itemId: 'inv-1',
      audience: 'everyone',
      until: null,
      actorUserId: 'u-1',
    });
  });
});
