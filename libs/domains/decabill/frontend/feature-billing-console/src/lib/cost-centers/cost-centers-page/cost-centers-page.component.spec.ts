import '@angular/localize/init';

import type { CostCenterListItem } from '@forepath/decabill/frontend/data-access-billing-console';

import { costCenterLabel, costCenterPercent, costCenterPreviousPeriod, costCenterBarChart } from '../cost-centers-ui';

import { costCenterTree } from './cost-centers-page.component';

const center = (id: string, number: string, parentId: string | null = null) =>
  ({ id, number, name: `CC ${number}`, parentId }) as CostCenterListItem;

describe('cost center overview helpers', () => {
  it('orders the hierarchy depth-first with depths (orphans at the top level)', () => {
    const rows = costCenterTree([
      center('b', '200'),
      center('a1', '110', 'a'),
      center('a', '100'),
      center('a11', '111', 'a1'),
      center('x', '300', 'missing'),
    ]);

    expect(rows.map((r) => [r.number, r.depth])).toEqual([
      ['100', 0],
      ['110', 1],
      ['111', 2],
      ['200', 0],
      ['300', 0],
    ]);
  });

  it('survives cycles in the data', () => {
    expect(costCenterTree([center('a', '1', 'b'), center('b', '2', 'a')])).toEqual([]);
  });

  it('formats labels, percents and periods', () => {
    expect(costCenterLabel({ number: '100', name: 'Sales' })).toBe('100 Sales');
    expect(costCenterLabel(null)).toBe('Unassigned');
    expect(costCenterPercent(null)).toBe('-');
    expect(costCenterPreviousPeriod(new Date(2026, 0, 10))).toBe('2025-12');
  });

  it('builds no bar chart without values', () => {
    expect(costCenterBarChart([], [])).toBeNull();
    expect(costCenterBarChart(['A'], [{ name: 'x', data: [0] }])).toBeNull();
    expect(costCenterBarChart(['A'], [{ name: 'x', data: [5] }])?.plotOptions).toEqual(
      expect.objectContaining({ bar: expect.objectContaining({ horizontal: true }) }),
    );
  });
});
