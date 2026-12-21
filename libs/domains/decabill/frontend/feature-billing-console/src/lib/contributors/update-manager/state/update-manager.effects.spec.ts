import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store } from '@ngrx/store';
import { Observable, of, throwError, toArray } from 'rxjs';

import { UPDATE_MANAGER_FEATURE_KEY } from '../update-manager.constants';
import { UpdateManagerService } from '../update-manager.service';

import {
  enterUpdateManager,
  loadHistory,
  loadOverview,
  loadOverviewFailure,
  loadOverviewSuccess,
  loadRunDetail,
  loadRuns,
  loadRunsSuccess,
  pollRun,
  pollRunSuccess,
  select,
  startTask,
  taskFailure,
  taskStarted,
} from './update-manager.actions';
import {
  loadUpdateManagerHistoryOnSelect$,
  loadUpdateManagerOnEnter$,
  loadUpdateManagerOverview$,
  loadUpdateManagerRunDetailOnSelect$,
  normalizeUpdateManagerError,
  pollUpdateManagerActiveRun$,
  reloadUpdateManagerAfterRunFinished$,
  startUpdateManagerTask$,
} from './update-manager.effects';
import { initialUpdateManagerState } from './update-manager.reducer';
import { OVERVIEW, RUN } from './update-manager.test-fixtures';

describe('updateManagerEffects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;
  let state: Record<string, unknown>;
  const run = <T>(effect: (...args: never[]) => Observable<T>) =>
    TestBed.runInInjectionContext(() => (effect as (actions: Observable<unknown>) => Observable<T>)(actions$));

  beforeEach(() => {
    state = {
      ...initialUpdateManagerState,
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      adminMode: true,
      overview: OVERVIEW,
    };
    service = {
      getOverview: jest.fn().mockReturnValue(of(OVERVIEW)),
      startTask: jest.fn().mockReturnValue(of(RUN)),
    };
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$ as Observable<never>),
        { provide: UpdateManagerService, useValue: service },
        {
          provide: Store,
          useValue: {
            select: jest.fn((selector: (root: unknown) => unknown) =>
              of(selector({ [UPDATE_MANAGER_FEATURE_KEY]: state })),
            ),
          },
        },
      ],
    });
    TestBed.inject(Actions);
  });

  it('loads the overview and runs on enter', (done) => {
    actions$ = of(enterUpdateManager({ subscriptionId: 'sub-1', itemId: 'item-1' }));
    run(loadUpdateManagerOnEnter$)
      .pipe(toArray())
      .subscribe((emitted) => {
        expect(emitted).toEqual([loadOverview({}), loadRuns({})]);
        done();
      });
  });

  it('loads the overview in admin mode and maps errors', (done) => {
    actions$ = of(loadOverview({}));
    service['getOverview']
      .mockReturnValueOnce(of(OVERVIEW))
      .mockReturnValueOnce(throwError(() => ({ error: { message: 'SSH down' } })));
    run(loadUpdateManagerOverview$).subscribe((action) => {
      expect(action).toEqual(loadOverviewSuccess({ overview: OVERVIEW }));
      expect(service['getOverview']).toHaveBeenCalledWith('sub-1', 'item-1', true);

      actions$ = of(loadOverview({}));
      run(loadUpdateManagerOverview$).subscribe((failure) => {
        expect(failure).toEqual(loadOverviewFailure({ error: 'SSH down' }));
        done();
      });
    });
  });

  it('loads the history once for the system manager and the detail of a task', (done) => {
    actions$ = of(
      select({ selection: { type: 'manager', id: 'snap' } }),
      select({ selection: { type: 'manager', id: 'apt' } }),
    );
    run(loadUpdateManagerHistoryOnSelect$)
      .pipe(toArray())
      .subscribe((emitted) => {
        expect(emitted).toEqual([loadHistory()]);

        actions$ = of(select({ selection: { type: 'run', id: 'run-1' } }));
        run(loadUpdateManagerRunDetailOnSelect$).subscribe((action) => {
          expect(action).toEqual(loadRunDetail({ runId: 'run-1' }));
          done();
        });
      });
  });

  it('starts tasks and maps failures', (done) => {
    actions$ = of(startTask({ key: 'k', request: { kind: 'refresh' } }));
    run(startUpdateManagerTask$).subscribe((action) => {
      expect(action).toEqual(taskStarted({ run: RUN }));
      expect(service['startTask']).toHaveBeenCalledWith('sub-1', 'item-1', { kind: 'refresh' }, true);

      service['startTask'].mockReturnValue(throwError(() => ({ error: { message: ['busy'] } })));
      run(startUpdateManagerTask$).subscribe((failure) => {
        expect(failure).toEqual(taskFailure({ error: 'busy' }));
        done();
      });
    });
  });

  it('polls the running task and stops once the run list has none', fakeAsync(() => {
    const emitted: unknown[] = [];

    actions$ = of(taskStarted({ run: RUN }));
    run(pollUpdateManagerActiveRun$).subscribe((action) => emitted.push(action));
    tick(4_000);
    expect(emitted).toEqual([pollRun({ runId: 'run-1' })]);

    const stopped: unknown[] = [];

    actions$ = of(
      loadRunsSuccess({ runs: [{ ...RUN, status: 'completed' }] }),
      // A finished run opened from the list does not restart or end anything by itself.
      pollRunSuccess({ run: { ...RUN, status: 'completed', logTail: '' } }),
    );
    run(pollUpdateManagerActiveRun$).subscribe((action) => stopped.push(action));
    tick(10_000);
    expect(stopped).toEqual([]);
  }));

  it('reloads the state once a task finished', (done) => {
    actions$ = of(
      pollRunSuccess({ run: { ...RUN, logTail: '' } }),
      pollRunSuccess({ run: { ...RUN, status: 'failed', logTail: '' } }),
    );
    run(reloadUpdateManagerAfterRunFinished$)
      .pipe(toArray())
      .subscribe((emitted) => {
        expect(emitted).toEqual([loadOverview({ silent: true }), loadRuns({ silent: true })]);
        done();
      });
  });

  it('normalizes errors', () => {
    expect(normalizeUpdateManagerError(new Error('x'))).toBe('x');
    expect(normalizeUpdateManagerError('y')).toBe('y');
    expect(normalizeUpdateManagerError({})).toBe('An unexpected error occurred');
  });
});
