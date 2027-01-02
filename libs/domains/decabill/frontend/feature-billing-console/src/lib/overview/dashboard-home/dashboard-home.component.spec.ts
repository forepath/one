import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OWN_CUSTOMER } from '@decabill/profiles-api';
import {
  CustomerAccountStandingService,
  CustomerTasksService,
  ShopFacade,
  type CustomerTask,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { DashboardHomeComponent } from './dashboard-home.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));
jest.mock('ng-apexcharts', () => {
  const { NgModule } = jest.requireActual('@angular/core');

  @NgModule({})
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

const task = (itemId: string, checkedUntil: string | null = null): CustomerTask => ({
  type: 'offer.pending',
  itemId,
  severity: 'info',
  occurredAt: null,
  params: { number: itemId },
  checkedUntil,
});

describe('DashboardHomeComponent', () => {
  let fixture: ComponentFixture<DashboardHomeComponent>;
  const tasks = { list: jest.fn(), check: jest.fn(), uncheck: jest.fn() };
  const notify = { error: jest.fn() };
  const standing = { get: jest.fn() };
  let profile$: BehaviorSubject<unknown>;
  let twoFactor$: BehaviorSubject<unknown>;
  const all = (id: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const box = (index: number) => all('dashboard-task')[index].querySelector('input') as HTMLInputElement;
  const create = () => {
    TestBed.configureTestingModule({
      imports: [DashboardHomeComponent],
      providers: [
        provideRouter([]),
        { provide: CustomerTasksService, useValue: tasks },
        { provide: NotifyService, useValue: notify },
        {
          provide: offeredToken(OWN_CUSTOMER),
          useValue: {
            profile$: profile$,
            loading$: of(false),
          },
        },
        {
          provide: ShopFacade,
          useValue: { deliveryAddressesLoaded$: of(true), deliveryAddresses$: of([]) },
        },
        { provide: AuthenticationFacade, useValue: { twoFactorStatus$: twoFactor$ } },
        { provide: CustomerAccountStandingService, useValue: standing },
      ],
    });
    fixture = TestBed.createComponent(DashboardHomeComponent);
    fixture.detectChanges();
  };

  beforeEach(() => {
    jest.resetAllMocks();
    profile$ = new BehaviorSubject<unknown>({ id: 'p' });
    twoFactor$ = new BehaviorSubject<unknown>(null);
    standing.get.mockReturnValue(of({ step: 'very_good', checks: [{ id: 'invoices', state: 'ok' }] }));
    tasks.list.mockReturnValue(of([task('O-1'), task('O-2')]));
  });

  it('checks a task off until midnight and keeps its place', () => {
    tasks.check.mockReturnValue(new Subject());
    create();
    box(0).click();
    fixture.detectChanges();

    const [checked, until] = tasks.check.mock.calls[0];

    expect(checked).toMatchObject({ type: 'offer.pending', itemId: 'O-1' });
    expect([until.getHours(), until.getMinutes()]).toEqual([0, 0]);
    expect(until.getTime()).toBeGreaterThan(Date.now());
    expect(all('dashboard-task')[0].classList).toContain('dashboard-home__row--done');
  });

  it('takes a refused change back and says so', () => {
    tasks.list.mockReturnValue(of([task('O-1', '2026-12-31T23:00:00Z')]));
    tasks.uncheck.mockReturnValue(throwError(() => new Error('no')));
    create();
    box(0).click();
    fixture.detectChanges();
    expect(all('dashboard-task')[0].classList).toContain('dashboard-home__row--done');
    expect(notify.error).toHaveBeenCalledTimes(1);
  });

  it('shows an error instead of an empty list when tasks cannot be loaded', () => {
    tasks.list.mockReturnValue(throwError(() => new Error('no')));
    create();
    expect(all('dashboard-tasks')[0].textContent).toContain('Tasks could not be loaded');
  });

  it('shows the step with its reasons, worst first as the server sends them', () => {
    standing.get.mockReturnValue(
      of({
        step: 'needs_attention',
        checks: [
          { id: 'invoices', state: 'attention', reason: 'overdue', count: 2 },
          { id: 'billing_profile', state: 'ok' },
        ],
      }),
    );
    create();
    expect(all('standing-gauge')[0].getAttribute('aria-label')).toBe('Your account: Needs attention');
    expect(all('standing-summary')[0].textContent).toBe('1 item to check');
    expect(all('standing-invoices')[0].textContent).toContain('2 overdue');
    expect(all('dashboard-standing')[0].querySelector('a')?.getAttribute('href')).toBe('/invoices');
  });

  it('keeps the place of gauge and rows while loading', () => {
    standing.get.mockReturnValue(new Subject());
    create();
    expect(all('standing-gauge')[0].getAttribute('aria-busy')).toBe('true');
    expect(all('dashboard-standing')[0].querySelectorAll('.placeholder')).toHaveLength(5);
  });

  it('shows an error instead of a step when the account cannot be checked', () => {
    standing.get.mockReturnValue(throwError(() => new Error('no')));
    create();
    expect(all('standing-gauge')).toHaveLength(0);
    expect(all('dashboard-standing')[0].textContent).toContain('could not be checked');
  });

  it('asks again only when account data changes in the store', () => {
    jest.useFakeTimers();

    try {
      create();
      twoFactor$.next({ totpEnabled: false });
      profile$.next({ id: 'p' });
      jest.runAllTimers();
      expect(standing.get).toHaveBeenCalledTimes(1);

      twoFactor$.next({ totpEnabled: true });
      profile$.next({ id: 'p', autoBillingEnabled: true });
      jest.runAllTimers();
      expect(standing.get).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
