// archiver ships ESM only; the jobs load the services that use it.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { buildJobId, type JobEnqueuer, type JobTarget } from '@forepath/shared/backend';

import { DatevExportScope } from '../constants/datev-export.constants';

import { AdminBillNowEnqueueAdapter } from './admin-bill-now-enqueue.adapter';
import { BackorderRetryEnqueueAdapter } from './backorder-retry-enqueue.adapter';
import { DatevExportEnqueueAdapter } from './datev-export-enqueue.adapter';
import { DunningEnqueueAdapter } from './dunning-enqueue.adapter';
import { PlanPriceMigrateEnqueueAdapter } from './plan-price-migrate-enqueue.adapter';
import { SpoolerEnqueueAdapter } from './spooler-enqueue.adapter';
import { VatIdValidationEnqueueAdapter } from './vat-id-validation-enqueue.adapter';

describe('enqueue adapters', () => {
  const calls: Array<{ queue: string; name: string; id: string; delayMs?: number }> = [];
  const idOf = ([namespace, ...parts]: ReadonlyArray<string | number | undefined>) =>
    buildJobId(String(namespace), ...parts);
  const jobs = {
    enqueue: jest.fn(async (target: JobTarget, payload: object, options: { delayMs?: number } = {}) => {
      calls.push({ queue: target.queue, name: target.unitName, id: idOf(target.id?.(payload) ?? []), ...options });
    }),
    start: jest.fn(async (target: JobTarget, _start: object, id: string[]) => {
      calls.push({ queue: target.coordinatorQueue, name: target.coordinatorName, id: idOf(id) });
    }),
  } as unknown as JobEnqueuer;
  const last = () => calls[calls.length - 1];
  const tenantId = 'acme';

  it('starts "Bill now" in the billing queue, ahead of the schedules', async () => {
    await new AdminBillNowEnqueueAdapter(jobs).enqueueCoordinator({
      requestId: 'r1',
      adminUserId: 'a1',
      tenantId,
      scope: 'all',
    });
    expect(last()).toEqual({
      queue: 'billing',
      name: 'admin-bill-now.coordinator',
      id: buildJobId('admin-bill-now-request', 'r1'),
    });
  });

  it('uses the same id as the schedule, so that nothing runs twice', async () => {
    await new BackorderRetryEnqueueAdapter(jobs).enqueueRetry({ backorderId: 'b1', tenantId });
    expect(last()).toEqual({ queue: 'services', name: 'backorder-retry.unit', id: 'backorder-retry.acme.b1' });

    await new DunningEnqueueAdapter(jobs).enqueueInvoice({ invoiceId: 'i1', tenantId }, { delayMs: 500 });
    expect(last()).toEqual({
      queue: 'billing',
      name: 'dunning.unit',
      id: buildJobId('dunning:invoice', 'acme', 'i1'),
      delayMs: 500,
    });
  });

  it('exports per tenant, or once for all tenants together', async () => {
    const adapter = new DatevExportEnqueueAdapter(jobs);
    const month = { tenantId, year: 2026, month: 1, triggeredBy: 'admin' };

    await adapter.enqueueUnit({ ...month, scope: DatevExportScope.TENANT });
    expect(last()).toEqual({
      queue: 'output',
      name: 'datev-export.unit',
      id: buildJobId('datev-export:tenant', 'acme', '2026-01'),
    });

    await adapter.enqueueUnit({ ...month, scope: DatevExportScope.UNIFIED });
    expect(last().id).toBe(buildJobId('datev-export:unified', '2026-01'));
  });

  it('hands over the other jobs', async () => {
    await new PlanPriceMigrateEnqueueAdapter(jobs).enqueueUnit({
      tenantId,
      planId: 'p1',
      changeId: 'c1',
      runDate: '2026-01-01',
      previousPricing: {} as never,
    });
    expect(last()).toEqual({ queue: 'billing', name: 'plan-price-migrate.unit', id: 'plan-price-migrate.c1' });

    await new SpoolerEnqueueAdapter(jobs).enqueueUnit({ spoolJobId: 's1', tenantId });
    expect(last()).toEqual({ queue: 'output', name: 'spooler.unit', id: 'spooler.s1' });

    await new VatIdValidationEnqueueAdapter(jobs).enqueueUnit({ profileId: 'p1', userId: 'u1', vatId: 'DE1' });
    expect(last()).toEqual({
      queue: 'accounting',
      name: 'vat-id-validation.unit',
      id: expect.stringMatching(/^vat-id-validation\.p1\.[0-9a-f]{24}$/),
    });
    // The Queues page shows the id, so the VAT id itself is not in it
    expect(last().id).not.toContain('DE1');
  });
});
