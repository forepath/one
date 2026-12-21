import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store } from '@ngrx/store';
import { Observable, of, throwError } from 'rxjs';

import { NETWORK_MANAGER_FEATURE_KEY } from '../network-manager.constants';
import { NetworkManagerService } from '../network-manager.service';

import {
  applyNetworkChange,
  applyNetworkChangeFailure,
  applyNetworkChangeSuccess,
  enterNetworkManager,
  loadNetworkOverview,
  loadNetworkOverviewFailure,
  loadNetworkOverviewSuccess,
  runNetworkTooling,
  runNetworkToolingStarted,
} from './network-manager.actions';
import {
  applyNetworkChange$,
  loadNetworkOverview$,
  loadNetworkOverviewOnEnter$,
  normalizeNetworkManagerError,
  pollNetworkOverview$,
  reloadNetworkOverviewAfterChange$,
  runNetworkTooling$,
} from './network-manager.effects';
import { initialNetworkManagerState } from './network-manager.reducer';
import { OVERVIEW } from './network-manager.test-fixtures';

describe('networkManagerEffects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;
  const state = { ...initialNetworkManagerState, subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true };
  const run = <T>(effect: (actions: Observable<unknown>) => Observable<T>) =>
    TestBed.runInInjectionContext(() => effect(actions$ as never));

  beforeEach(() => {
    jest.useRealTimers();
    service = {
      getOverview: jest.fn().mockReturnValue(of(OVERVIEW)),
      installTooling: jest.fn().mockReturnValue(of({ started: true })),
      applyChange: jest.fn().mockReturnValue(of({ changeId: 'c1', status: 'applied' })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$ as Observable<never>),
        { provide: NetworkManagerService, useValue: service },
        {
          provide: Store,
          useValue: {
            select: jest.fn((selector: (root: unknown) => unknown) =>
              of(selector({ [NETWORK_MANAGER_FEATURE_KEY]: state })),
            ),
          },
        },
      ],
    });
    TestBed.inject(Actions);
  });

  it('loads the overview on enter (admin path)', (done) => {
    actions$ = of(enterNetworkManager({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true }));
    run(loadNetworkOverviewOnEnter$).subscribe((action) => {
      expect(action).toEqual(loadNetworkOverview({}));
      done();
    });
  });

  it('maps the overview and its errors', (done) => {
    actions$ = of(loadNetworkOverview({}));
    run(loadNetworkOverview$).subscribe((action) => {
      expect(service.getOverview).toHaveBeenCalledWith('sub-1', 'item-1', true);
      expect(action).toEqual(loadNetworkOverviewSuccess({ overview: OVERVIEW }));

      service.getOverview.mockReturnValue(throwError(() => ({ error: { message: 'unreachable' } })));
      run(loadNetworkOverview$).subscribe((failure) => {
        expect(failure).toEqual(loadNetworkOverviewFailure({ error: 'unreachable' }));
        done();
      });
    });
  });

  it('applies changes and reports failures', (done) => {
    actions$ = of(applyNetworkChange({ change: { type: 'deleteRule', ruleId: 'rule-2' } }));
    run(applyNetworkChange$).subscribe((action) => {
      expect(service.applyChange).toHaveBeenCalledWith(
        'sub-1',
        'item-1',
        { type: 'deleteRule', ruleId: 'rule-2' },
        true,
      );
      expect(action).toEqual(
        applyNetworkChangeSuccess({ result: { changeId: 'c1', status: 'applied' }, kind: 'deleteRule' }),
      );

      service.applyChange.mockReturnValue(throwError(() => ({ error: { message: ['bad port'] } })));
      run(applyNetworkChange$).subscribe((failure) => {
        expect(failure).toEqual(applyNetworkChangeFailure({ error: 'bad port' }));
        done();
      });
    });
  });

  it('starts tooling jobs', (done) => {
    actions$ = of(runNetworkTooling());
    run(runNetworkTooling$).subscribe((action) => {
      expect(service.installTooling).toHaveBeenCalledWith('sub-1', 'item-1', true);
      expect(action).toEqual(runNetworkToolingStarted());
      done();
    });
  });

  it('reloads silently after changes', (done) => {
    actions$ = of(applyNetworkChangeFailure({ error: 'x' }));
    run(reloadNetworkOverviewAfterChange$).subscribe((action) => {
      expect(action).toEqual(loadNetworkOverview({ silent: true }));
      done();
    });
  });

  it('polls only while the tooling is busy or a rollback is pending', () => {
    jest.useFakeTimers();

    const emitted: unknown[] = [];

    actions$ = of(loadNetworkOverviewSuccess({ overview: OVERVIEW }));
    run(pollNetworkOverview$).subscribe((action) => emitted.push(action));
    jest.advanceTimersByTime(20_000);
    expect(emitted).toEqual([]);

    actions$ = of(
      loadNetworkOverviewSuccess({
        overview: {
          ...OVERVIEW,
          changes: [
            {
              id: 'c1',
              kind: 'firewall.enable',
              status: 'rollback_pending',
              details: {},
              error: null,
              createdAt: '',
              confirmedAt: null,
            },
          ],
        },
      }),
    );
    run(pollNetworkOverview$).subscribe((action) => emitted.push(action));
    jest.advanceTimersByTime(20_000);
    expect(emitted).toEqual([loadNetworkOverview({ silent: true })]);
    jest.useRealTimers();
  });

  it('normalizes errors', () => {
    expect(normalizeNetworkManagerError(new Error('boom'))).toBe('boom');
    expect(normalizeNetworkManagerError({})).toBe('An unexpected error occurred');
  });
});
