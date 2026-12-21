import '@angular/localize/init';

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { AdminCostCentersService, CostCentersFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, throwError } from 'rxjs';

import { CostCenterJournalPageComponent } from './cost-center-journal-page.component';

const resource = () => new BehaviorSubject({ data: null, loading: false, error: null, loaded: false });

describe('CostCenterJournalPageComponent feedback', () => {
  let facade: Record<string, unknown> & {
    mutating$: BehaviorSubject<boolean>;
    mutationError$: BehaviorSubject<string | null>;
  };
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const service = { exportBookings: jest.fn() };

  function create(): CostCenterJournalPageComponent {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    facade = {
      bookings$: resource(),
      options$: new BehaviorSubject(null),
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
        { provide: NotifyService, useValue: notify },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        { provide: Router, useValue: { navigate: jest.fn().mockResolvedValue(true) } },
        { provide: AdminCostCentersService, useValue: service },
      ],
    });

    return TestBed.runInInjectionContext(() => new CostCenterJournalPageComponent());
  }

  function failMutation(message: string): void {
    facade.mutating$.next(true);
    facade.mutationError$.next(message);
    facade.mutating$.next(false);
  }

  it('toasts a failed CSV export', async () => {
    const page = create();

    service.exportBookings.mockReturnValue(throwError(() => new Error('boom')));
    await page.exportCsv();

    expect(notify.error).toHaveBeenCalledWith('The export could not be created.');
    expect(page.exporting()).toBe(false);
  });

  it('leaves reallocation errors to the open dialog', () => {
    const page = create();

    page.ngOnInit();
    failMutation('Amount too high');

    expect(notify.error).not.toHaveBeenCalled();
  });
});
