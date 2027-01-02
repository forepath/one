import '@angular/localize/init';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  CostCentersFacade,
  type CostCenterListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { BehaviorSubject } from 'rxjs';

import { costCenterLabel, costCenterPercent, costCenterPreviousPeriod, costCenterBarChart } from '../cost-centers-ui';

import { CostCentersPageComponent, costCenterTree } from './cost-centers-page.component';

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

describe('CostCentersPageComponent feedback', () => {
  const resource = () => new BehaviorSubject({ data: null, loading: false, error: null, loaded: false });
  let facade: Record<string, unknown> & { mutate: jest.Mock };
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };

  function create() {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    facade = {
      list$: resource(),
      statistics$: resource(),
      viewTenantId$: new BehaviorSubject<string | null>(null),
      mutating$: new BehaviorSubject(false),
      mutationError$: new BehaviorSubject<string | null>(null),
      lastMutation$: new BehaviorSubject<unknown>(null),
      load: jest.fn(),
      mutate: jest.fn(),
      clearMutation: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: CostCentersFacade, useValue: facade },
        {
          provide: BillingCapabilitiesFacade,
          useValue: { globalViewsAllowed$: new BehaviorSubject(true), loadCapabilities: jest.fn() },
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        { provide: NotifyService, useValue: notify },
      ],
    });

    return TestBed.runInInjectionContext(() => new CostCentersPageComponent());
  }

  it('toasts the sync result', () => {
    const page = create();

    page.ngOnInit();
    page.sync();
    (facade['lastMutation$'] as BehaviorSubject<unknown>).next({ kind: 'sync', result: { result: { a: 2, b: 1 } } });
    TestBed.tick();

    expect(facade.mutate).toHaveBeenCalledWith({ kind: 'sync' });
    expect(notify.success).toHaveBeenCalledWith('3 new document events booked.');
  });

  it('closes the rebuild dialog with a success toast', () => {
    const page = create();

    page.rebuildOpen.set(true);
    (facade['lastMutation$'] as BehaviorSubject<unknown>).next({ kind: 'rebuild', result: null });
    TestBed.tick();

    expect(page.rebuildOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('The period was rebuilt with the current assignments.');
  });

  it('toasts a failed sync, but leaves dialog errors inline', () => {
    const page = create();
    const mutating$ = facade['mutating$'] as BehaviorSubject<boolean>;
    const mutationError$ = facade['mutationError$'] as BehaviorSubject<string | null>;

    page.ngOnInit();
    mutating$.next(true);
    mutationError$.next('Sync failed');
    mutating$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Sync failed');

    notify.error.mockClear();
    page.confirmDeleteOpen.set(true);
    mutating$.next(true);
    mutating$.next(false);
    expect(notify.error).not.toHaveBeenCalled();
  });
});
