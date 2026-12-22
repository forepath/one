import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AdminBackordersFacade, type AdminBackorderRow } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, Subject } from 'rxjs';

import { AdminBackordersPageComponent } from './admin-backorders-page.component';

// The delivery address lines pull in the country list (i18n-iso-countries JSON locales), not needed here.
jest.mock('../billing-country-options', () => ({
  getCountryDisplayName: (code: string) => code,
}));

const row = (overrides: Partial<AdminBackorderRow> = {}): AdminBackorderRow => ({
  kind: 'plan',
  id: 'b1',
  number: null,
  userId: 'u1',
  customerEmail: 'customer@example.com',
  customerName: null,
  title: 'Cloud S',
  itemCount: 1,
  status: 'pending',
  reason: null,
  planId: 'plan-1',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

describe('AdminBackordersPageComponent (results as toasts)', () => {
  let mutated$: Subject<{ kind: string; outcome: unknown; bulk?: unknown }>;
  let mutationFailed$: Subject<{ kind: string; error: string }>;
  let facade: Record<string, unknown>;
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock };
  let component: AdminBackordersPageComponent;

  beforeEach(() => {
    mutated$ = new Subject();
    mutationFailed$ = new Subject();
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn() };
    facade = {
      backorders$: of([row()]),
      total$: of(1),
      loading$: of(false),
      error$: of(null),
      summary$: of(null),
      mutating$: of(false),
      mutationError$: of(null),
      mutated$,
      mutationFailed$,
      load: jest.fn(),
      loadSummary: jest.fn(),
      mutate: jest.fn(),
      clearError: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminBackordersFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: Router, useValue: { navigate: jest.fn() } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminBackordersPageComponent());
  });

  it('toasts the outcome of a row retry', () => {
    component.onRowAction(row(), 'retry');
    expect(facade['mutate']).toHaveBeenCalledWith({ kind: 'retryPlan', id: 'b1' });

    mutated$.next({ kind: 'retryPlan', outcome: { status: 'fulfilled' } });

    expect(notify.result).toHaveBeenCalledWith({
      tone: 'success',
      message: 'The backorder of Cloud S was fulfilled.',
    });
  });

  it('toasts retry failures but leaves dialog errors to the dialogs', () => {
    mutationFailed$.next({ kind: 'retryPlan', error: 'Provider unavailable' });
    mutationFailed$.next({ kind: 'cancelPlan', error: 'Already fulfilled' });

    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(notify.error).toHaveBeenCalledWith('Provider unavailable');
  });
});
