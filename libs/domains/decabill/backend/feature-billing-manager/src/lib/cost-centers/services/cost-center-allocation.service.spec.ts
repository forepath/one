import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { CostCenterAllocationTrigger } from '../constants/cost-center.constants';
import type { CostCenterAllocationKeyDto } from '../dto/cost-center.dto';

import {
  allocationPeriodEnd,
  CostCenterAllocationService,
  previousAllocationPeriod,
  splitCentsByPercent,
} from './cost-center-allocation.service';
import type { CostCenterLedgerService } from './cost-center-ledger.service';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

/** Manager whose `query` answers by the first matching SQL fragment. */
function manager(answers: Array<[RegExp, unknown]>, calls: Array<{ sql: string; params: unknown[] }> = []) {
  return {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });

      for (const [pattern, answer] of answers) {
        if (pattern.test(sql))
          return typeof answer === 'function' ? (answer as (p: unknown[]) => unknown)(params) : answer;
      }

      return [];
    }),
  } as unknown as EntityManager;
}

function service(m: EntityManager, ledger: Partial<CostCenterLedgerService> = {}) {
  const dataSource = {
    manager: m,
    query: (sql: string, params?: unknown[]) => m.query(sql, params),
    transaction: jest.fn(async (run: (em: EntityManager) => unknown) => run(m)),
  } as unknown as DataSource;
  const fullLedger = { insertRows: jest.fn(), newGroupId: () => 'g', ...ledger } as unknown as CostCenterLedgerService;

  return { svc: new CostCenterAllocationService(dataSource, fullLedger), ledger: fullLedger };
}

describe('allocation helpers', () => {
  it('splits cents by percent without losing a cent', () => {
    expect(splitCentsByPercent(10000, [33.3333, 33.3333, 33.3334])).toEqual([3333, 3333, 3334]);
    expect(splitCentsByPercent(100, [50, 50])).toEqual([50, 50]);
    expect(splitCentsByPercent(-1001, [50, 50]).reduce((s, v) => s + v, 0)).toBe(-1001);
  });

  it('computes period ends and the previous period', () => {
    expect(allocationPeriodEnd('2026-02')).toBe('2026-02-28');
    expect(allocationPeriodEnd('2028-02')).toBe('2028-02-29');
    expect(allocationPeriodEnd('2026-12')).toBe('2026-12-31');
    expect(previousAllocationPeriod(new Date(Date.UTC(2026, 0, 15)))).toBe('2025-12');
    expect(previousAllocationPeriod(new Date(Date.UTC(2026, 6, 1)))).toBe('2026-06');
  });
});

describe('CostCenterAllocationService', () => {
  const dto = (shares: Array<[string, number]>, source = A): CostCenterAllocationKeyDto =>
    ({
      name: 'IT',
      sourceCostCenterId: source,
      shares: shares.map(([costCenterId, percent]) => ({ costCenterId, percent })),
    }) as CostCenterAllocationKeyDto;

  it('rejects keys whose shares do not add up to 100 %, repeat a receiver or include the sender', async () => {
    const { svc } = service(manager([]));

    await expect(
      svc.createKey(
        'acme',
        dto([
          [B, 60],
          [C, 30],
        ]),
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      svc.createKey(
        'acme',
        dto([
          [B, 50],
          [B, 50],
        ]),
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      svc.createKey(
        'acme',
        dto([
          [A, 50],
          [B, 50],
        ]),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects cost centers of other tenants', async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    // Only the sender belongs to the tenant.
    const { svc } = service(
      manager([[/FROM billing_cost_centers WHERE tenant_id = \$1 AND id = ANY/, [{ id: A }]]], calls),
    );

    await expect(svc.createKey('acme', dto([[B, 100]]))).rejects.toThrow('Unknown cost center');
    expect(calls[0].params[0]).toBe('acme');
  });

  it('allows one active key per sender', async () => {
    const { svc } = service(
      manager([
        [/FROM billing_cost_centers WHERE tenant_id/, [{ id: A }, { id: B }]],
        [/source_cost_center_id = \$2 AND active/, [{ '?column?': 1 }]],
      ]),
    );

    await expect(svc.createKey('acme', dto([[B, 100]]))).rejects.toThrow(ConflictException);
  });

  it('books sender −base and receivers +share for a month', async () => {
    const key = {
      id: 'k',
      name: 'IT',
      tenant_id: 'acme',
      source_cost_center_id: A,
      active: true,
      shares: [
        { costCenterId: B, percent: 60 },
        { costCenterId: C, percent: 40 },
      ],
    };
    const { svc, ledger } = service(
      manager([
        [/FOR UPDATE/, []],
        [/FROM billing_cost_center_allocation_keys WHERE id = \$1 AND tenant_id/, [key]],
        [/SUM\(b.amount\)/, [{ amount: '1000.01' }]],
        [
          /FROM billing_cost_centers WHERE id = ANY/,
          [
            { id: B, number: '200', name: 'Sales' },
            { id: C, number: '300', name: 'Ops' },
          ],
        ],
        [/status = 'booked'/, []],
        [/INSERT INTO billing_cost_center_allocation_runs/, [{ id: 'run-1' }]],
      ]),
    );

    await expect(svc.run('acme', 'k', '2026-03', CostCenterAllocationTrigger.MANUAL, 'u')).resolves.toEqual({
      runId: 'run-1',
      baseAmount: 1000.01,
      currency: 'EUR',
    });

    const rows = (ledger.insertRows as jest.Mock).mock.calls[0][1] as Array<{
      costCenterId: string;
      amount: number;
      bookingDate: string;
    }>;

    expect(rows.map((r) => [r.costCenterId, r.amount])).toEqual([
      [A, -1000.01],
      [B, 600.01],
      [C, 400],
    ]);
    expect(rows.every((r) => r.bookingDate === '2026-03-31')).toBe(true);
  });

  it('refuses a second run of a key and period, and empty manual runs', async () => {
    const key = {
      id: 'k',
      name: 'IT',
      tenant_id: 'acme',
      source_cost_center_id: A,
      active: true,
      shares: [{ costCenterId: B, percent: 100 }],
    };
    const base = (amount: string, booked: unknown[]) =>
      service(
        manager([
          [/FOR UPDATE/, []],
          [/FROM billing_cost_center_allocation_keys WHERE id = \$1 AND tenant_id/, [key]],
          [/SUM\(b.amount\)/, [{ amount }]],
          [/FROM billing_cost_centers WHERE id = ANY/, [{ id: B, number: '200', name: 'Sales' }]],
          [/status = 'booked'/, booked],
        ]),
      ).svc;

    await expect(
      base('10', [{ id: 'old' }]).run('acme', 'k', '2026-03', CostCenterAllocationTrigger.MANUAL, null),
    ).rejects.toThrow(ConflictException);
    await expect(base('0', []).run('acme', 'k', '2026-03', CostCenterAllocationTrigger.MANUAL, null)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      base('0', []).run('acme', 'k', '2026-03', CostCenterAllocationTrigger.AUTOMATIC, null),
    ).resolves.toBeNull();
  });

  it('does not reverse runs of other tenants', async () => {
    const { svc } = service(
      manager([[/FROM billing_cost_center_allocation_runs WHERE id = \$1 AND tenant_id = \$2/, []]]),
    );

    await expect(svc.reverseRun('acme', 'run-x', null)).rejects.toThrow(NotFoundException);
  });

  it('runs automatically only when the tenant enabled it', async () => {
    const { svc } = service(manager([]));
    const run = jest.spyOn(svc, 'run').mockResolvedValue({ runId: 'r', baseAmount: 1, currency: 'EUR' });

    delete process.env['BILLING_COST_CENTER_ALLOCATION_AUTO_RUN'];
    await expect(svc.autoRun('acme')).resolves.toBe(0);
    expect(run).not.toHaveBeenCalled();
  });
});
