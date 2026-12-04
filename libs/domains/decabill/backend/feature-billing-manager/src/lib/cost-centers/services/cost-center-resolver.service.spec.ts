import { BadRequestException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { CostCenterOrigin } from '../constants/cost-center.constants';

import { CostCenterResolverService } from './cost-center-resolver.service';

/** Fake tables: centers by id (tenant), assignments by `type:target`, the tenant default and subscription plans. */
function fakeManager(state: {
  centers: Record<string, { tenant: string; number: string }>;
  assignments?: Record<string, string>;
  defaults?: Record<string, string>;
  plans?: Record<string, string>;
}) {
  return {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes('FROM billing_subscriptions')) {
        const plan = state.plans?.[params[0] as string];

        return plan ? [{ plan_id: plan }] : [];
      }

      if (sql.includes('FROM billing_cost_center_assignments')) {
        const id = state.assignments?.[`${params[0]}:${params[1]}`];
        const center = id ? state.centers[id] : undefined;

        return center && center.tenant === params[2] ? [{ id, number: center.number }] : [];
      }

      if (sql.includes('is_default')) {
        const id = state.defaults?.[params[0] as string];

        return id ? [{ id, number: state.centers[id].number }] : [];
      }

      if (sql.includes('id = ANY')) {
        return (params[1] as string[]).filter((id) => state.centers[id]?.tenant === params[0]).map((id) => ({ id }));
      }

      if (sql.includes('WHERE id = $1 AND tenant_id = $2')) {
        const center = state.centers[params[0] as string];

        return center && center.tenant === params[1] ? [{ id: params[0], number: center.number }] : [];
      }

      if (sql.includes('number = $2')) {
        const hit = Object.entries(state.centers).find(([, c]) => c.tenant === params[0] && c.number === params[1]);

        return hit ? [{ id: hit[0], number: hit[1].number }] : [];
      }

      return [];
    }),
  } as unknown as EntityManager;
}

describe('CostCenterResolverService', () => {
  const resolver = new CostCenterResolverService();
  const centers = {
    line: { tenant: 'acme', number: '100' },
    project: { tenant: 'acme', number: '200' },
    plan: { tenant: 'acme', number: '300' },
    addon: { tenant: 'acme', number: '400' },
    fallback: { tenant: 'acme', number: '900' },
    foreign: { tenant: 'other', number: '999' },
  };

  it('follows the defaults chain: line, project, addon, plan, tenant default', async () => {
    const m = fakeManager({
      centers,
      assignments: { 'project:p1': 'project', 'service_plan:plan-1': 'plan', 'addon:a1': 'addon' },
      defaults: { acme: 'fallback' },
      plans: { s1: 'plan-1' },
    });
    const result = await resolver.resolveInvoiceLines(
      m,
      'acme',
      { projectId: null, subscriptionId: 's1' },
      [
        { id: 'l1', costCenterId: 'line' },
        { id: 'l2', addonId: 'a1' },
        { id: 'l3' },
        { id: 'l4', servicePlanId: 'unknown-plan' },
      ],
      '2026-03-01',
    );

    expect(result.get('l1')).toEqual({ costCenterId: 'line', number: '100', origin: CostCenterOrigin.LINE });
    expect(result.get('l2')?.origin).toBe(CostCenterOrigin.ADDON);
    expect(result.get('l3')).toEqual({ costCenterId: 'plan', number: '300', origin: CostCenterOrigin.SERVICE_PLAN });
    expect(result.get('l4')?.origin).toBe(CostCenterOrigin.TENANT_DEFAULT);

    const withProject = await resolver.resolveInvoiceLines(m, 'acme', { projectId: 'p1' }, [{ id: 'x' }], '2026-03-01');

    expect(withProject.get('x')?.origin).toBe(CostCenterOrigin.PROJECT);
  });

  it('ignores explicit cost centers of another tenant and falls back to unassigned', async () => {
    const m = fakeManager({ centers });
    const result = await resolver.resolveInvoiceLines(
      m,
      'acme',
      {},
      [{ id: 'l', costCenterId: 'foreign' }],
      '2026-03-01',
    );

    expect(result.get('l')).toEqual({ costCenterId: null, number: null, origin: CostCenterOrigin.UNASSIGNED });
  });

  it('resolves supplier lines (line, supplier default) and journal numbers', async () => {
    const m = fakeManager({ centers, assignments: { 'supplier:sup': 'project' }, defaults: { acme: 'fallback' } });
    const lines = await resolver.resolveSupplierLines(
      m,
      'acme',
      'sup',
      [{ id: 'a' }, { id: 'b', costCenterId: 'line' }],
      '2026-03-01',
    );

    expect(lines.get('a')?.origin).toBe(CostCenterOrigin.SUPPLIER);
    expect(lines.get('b')?.origin).toBe(CostCenterOrigin.LINE);
    expect((await resolver.resolveJournalLine(m, 'acme', '300', '2026-03-01')).costCenterId).toBe('plan');
    expect((await resolver.resolveJournalLine(m, 'acme', '999', '2026-03-01')).origin).toBe(
      CostCenterOrigin.TENANT_DEFAULT,
    );
  });

  it('validates explicit line cost centers against the tenant', async () => {
    const m = fakeManager({ centers });
    const withDataSource = new CostCenterResolverService({ manager: m } as unknown as DataSource);

    await expect(withDataSource.assertInTenant('acme', ['line', null, 'line'])).resolves.toBeUndefined();
    await expect(withDataSource.assertInTenant('acme', ['foreign'])).rejects.toThrow(BadRequestException);
  });
});
