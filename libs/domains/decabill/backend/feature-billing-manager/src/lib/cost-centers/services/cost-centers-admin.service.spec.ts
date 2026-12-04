import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import type { CostCenterAssignmentDto, CostCenterFieldsDto } from '../dto/cost-center.dto';
import type { CostCenterViewScope } from '../utils/cost-center-scope.util';

import type { CostCenterLedgerService } from './cost-center-ledger.service';
import { budgetMonthsInYear, CostCentersAdminService } from './cost-centers-admin.service';

const ID = '11111111-1111-4111-8111-111111111111';
const PARENT = '22222222-2222-4222-8222-222222222222';

function setup(answers: Array<[RegExp, unknown]>) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const m = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });

      for (const [pattern, answer] of answers) {
        if (pattern.test(sql)) return typeof answer === 'function' ? (answer as () => unknown)() : answer;
      }

      return [];
    }),
  } as unknown as EntityManager;
  const dataSource = {
    manager: m,
    query: (sql: string, params?: unknown[]) => m.query(sql, params),
    transaction: async (run: (em: EntityManager) => unknown) => run(m),
  } as unknown as DataSource;
  const ledger = { insertRows: jest.fn(), newGroupId: () => 'group-1' } as unknown as CostCenterLedgerService;

  return { svc: new CostCentersAdminService(dataSource, ledger), calls, ledger };
}

const scope = (tenantFilter: string | null): CostCenterViewScope => ({
  tenantFilter,
  requestTenantId: 'acme',
  global: tenantFilter === null,
});

describe('CostCentersAdminService', () => {
  it('scopes reads by tenant and hides foreign cost centers', async () => {
    const { svc, calls } = setup([]);

    await expect(svc.get(scope('acme'), ID)).rejects.toThrow(NotFoundException);
    expect(calls[0].params).toEqual([ID, 'acme']);
  });

  it('refuses to delete cost centers in use', async () => {
    const { svc } = setup([
      [/WHERE id = \$1 AND tenant_id = \$2/, [{ id: ID, tenant_id: 'acme' }]],
      [/AS bookings/, [{ bookings: 3, children: 0, keys: 0, lines: 0 }]],
    ]);

    await expect(svc.delete('acme', ID)).rejects.toThrow(ConflictException);
  });

  it('rejects a parent that is the cost center itself or one of its descendants', async () => {
    const { svc } = setup([
      [
        /WHERE id = \$1 AND tenant_id = \$2/,
        [{ id: ID, tenant_id: 'acme', kind: 'primary', is_default: false, active: true }],
      ],
      [/WITH RECURSIVE tree/, [{ '?column?': 1 }]],
    ]);

    await expect(
      svc.update('acme', ID, { number: '100', name: 'A', parentId: PARENT } as CostCenterFieldsDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('maps duplicate numbers to 409', async () => {
    const { svc } = setup([
      [/INSERT INTO billing_cost_centers/, () => Promise.reject(Object.assign(new Error('dup'), { code: '23505' }))],
    ]);

    await expect(svc.create('acme', { number: '100', name: 'A' } as CostCenterFieldsDto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('only assigns master data and cost centers of the written tenant', async () => {
    const dto = { targetType: 'supplier', targetId: PARENT, costCenterId: ID } as CostCenterAssignmentDto;
    const missingTarget = setup([]);

    await expect(missingTarget.svc.setAssignment('acme', dto)).rejects.toThrow(NotFoundException);
    expect(missingTarget.calls[0].sql).toContain('t.tenant_id = $2');

    const foreignCenter = setup([[/FROM billing_supplier_profiles t WHERE/, [{ id: PARENT }]]]);

    await expect(foreignCenter.svc.setAssignment('acme', dto)).rejects.toThrow('Cost center not found');
  });

  it('books a reallocation as two opposite rows of one group', async () => {
    const { svc, ledger } = setup([[/WHERE id = \$1 AND tenant_id = \$2/, [{ id: ID, number: '100' }]]]);

    await expect(
      svc.reallocate(
        'acme',
        {
          date: '2026-03-01',
          fromCostCenterId: ID,
          toCostCenterId: PARENT,
          direction: 'expense',
          amount: 12.345,
          description: 'Move',
        } as never,
        'user',
      ),
    ).resolves.toEqual({ groupId: 'group-1', currency: 'EUR' });

    const rows = (ledger.insertRows as jest.Mock).mock.calls[0][1] as Array<{ amount: number; groupId: string }>;

    expect(rows.map((r) => r.amount)).toEqual([-12.35, 12.35]);
    expect(rows.every((r) => r.groupId === 'group-1')).toBe(true);
    await expect(svc.reallocate('acme', { fromCostCenterId: ID, toCostCenterId: ID } as never, null)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('neutralises spreadsheet formulas in the CSV export', async () => {
    const { svc } = setup([
      [
        /FROM billing_cost_center_bookings b LEFT JOIN/,
        [
          {
            id: 'b',
            tenant_id: 'acme',
            booking_date: '2026-03-01',
            direction: 'expense',
            amount: -5,
            currency: 'EUR',
            source_type: 'reallocation',
            origin: 'manual',
            description: '=HYPERLINK("x")',
            document_number: '100;200',
          },
          {
            id: 'c',
            tenant_id: 'acme',
            booking_date: '2026-03-01',
            direction: 'expense',
            amount: 1,
            currency: 'EUR',
            source_type: 'supplier_invoice',
            origin: 'line',
            description: "-2+3+cmd|' /C calc'!A0",
            document_number: null,
          },
        ],
      ],
    ]);
    const csv = await svc.exportBookingsCsv(scope('acme'), {});

    expect(csv).toContain(`'=HYPERLINK(""x"")`);
    expect(csv).toContain('"100;200"');
    expect(csv).toContain(';-5.00;');
    expect(csv).toContain(`;'-2+3+cmd|' /C calc'!A0;`);
  });

  it('prorates budgets to the months of the period within the year', () => {
    expect(budgetMonthsInYear('2026-01-01', '2026-12-31', 2026)).toBe(12);
    expect(budgetMonthsInYear('2026-04-15', '2026-06-01', 2026)).toBe(3);
    expect(budgetMonthsInYear('2025-11-01', '2026-02-28', 2026)).toBe(2);
    expect(budgetMonthsInYear('2025-11-01', '2025-12-31', 2026)).toBe(0);
  });
});
