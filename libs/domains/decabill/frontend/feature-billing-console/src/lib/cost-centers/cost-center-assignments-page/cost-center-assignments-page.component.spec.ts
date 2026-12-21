import '@angular/localize/init';

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { CostCentersFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { CostCenterAssignmentsPageComponent } from './cost-center-assignments-page.component';

const resource = () => new BehaviorSubject({ data: null, loading: false, error: null, loaded: false });

describe('CostCenterAssignmentsPageComponent feedback', () => {
  let facade: Record<string, unknown> & {
    mutating$: BehaviorSubject<boolean>;
    mutationError$: BehaviorSubject<string | null>;
  };
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };

  function create(): CostCenterAssignmentsPageComponent {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    facade = {
      assignmentCoverage$: resource(),
      assignmentTargets$: resource(),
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
      ],
    });

    return TestBed.runInInjectionContext(() => new CostCenterAssignmentsPageComponent());
  }

  function failMutation(message: string): void {
    facade.mutating$.next(true);
    facade.mutationError$.next(message);
    facade.mutating$.next(false);
  }

  it('toasts a failed assignment change', () => {
    const page = create();

    page.ngOnInit();
    failMutation('Cost center inactive');

    expect(notify.error).toHaveBeenCalledWith('Cost center inactive');
  });
});
