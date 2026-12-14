import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store } from '@ngrx/store';
import { Observable, of, throwError, toArray } from 'rxjs';

import { CONTAINER_MANAGER_FEATURE_KEY } from '../container-manager.constants';
import { ContainerManagerService } from '../container-manager.service';

import {
  loadLogs,
  loadResources,
  loadResourcesFailure,
  loadResourcesSuccess,
  loadStatsHistory,
  removeResource,
  resourceActionFailure,
  resourceActionSuccess,
  runContainerAction,
  selectResource,
  setStatsHistoryRange,
  enterContainerManager,
} from './container-manager.actions';
import {
  loadContainerDetailsOnSelect$,
  loadContainerManagerResources$,
  loadContainerManagerStatsHistory$,
  loadResourcesOnEnter$,
  normalizeContainerManagerError,
  reloadResourcesAfterAction$,
  reloadStatsHistoryOnRange$,
  removeContainerManagerResource$,
  runContainerManagerContainerAction$,
} from './container-manager.effects';
import { initialContainerManagerState } from './container-manager.reducer';
import { RESOURCES } from './container-manager.test-fixtures';

describe('containerManagerEffects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;
  let state: Record<string, unknown>;
  const run = <T>(effect: (actions: Observable<unknown>) => Observable<T>) =>
    TestBed.runInInjectionContext(() => effect(actions$ as never));

  beforeEach(() => {
    state = { ...initialContainerManagerState, subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false };
    service = {
      listResources: jest.fn().mockReturnValue(of(RESOURCES)),
      getStatsHistory: jest.fn().mockReturnValue(of({ containerId: 'ctr-1', points: [] })),
      runContainerAction: jest.fn(),
      removeResource: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$ as Observable<never>),
        { provide: ContainerManagerService, useValue: service },
        {
          provide: Store,
          useValue: {
            select: jest.fn((selector: (root: unknown) => unknown) =>
              of(selector({ [CONTAINER_MANAGER_FEATURE_KEY]: state })),
            ),
          },
        },
      ],
    });
    TestBed.inject(Actions);
  });

  it('loads resources on enter', (done) => {
    actions$ = of(enterContainerManager({ subscriptionId: 'sub-1', itemId: 'item-1' }));
    run(loadResourcesOnEnter$).subscribe((action) => {
      expect(action).toEqual(loadResources({}));
      done();
    });
  });

  it('lists resources and maps failures to API messages', (done) => {
    actions$ = of(loadResources({}));
    run(loadContainerManagerResources$).subscribe((action) => {
      expect(action).toEqual(loadResourcesSuccess({ response: RESOURCES }));
      expect(service['listResources']).toHaveBeenCalledWith('sub-1', 'item-1', false);
      done();
    });
  });

  it('maps resource failures', (done) => {
    service['listResources'].mockReturnValue(throwError(() => ({ error: { message: 'SSH down' } })));
    actions$ = of(loadResources({}));
    run(loadContainerManagerResources$).subscribe((action) => {
      expect(action).toEqual(loadResourcesFailure({ error: 'SSH down' }));
      done();
    });
  });

  it('loads history and logs when a container opens, nothing for other types', (done) => {
    actions$ = of(
      selectResource({ ref: { type: 'image', id: 'sha256:img' } }),
      selectResource({ ref: { type: 'container', id: 'ctr-1' } }),
    );
    run(loadContainerDetailsOnSelect$)
      .pipe(toArray())
      .subscribe((emitted) => {
        expect(emitted).toEqual([
          loadStatsHistory({ containerId: 'ctr-1', adminMode: false }),
          loadLogs({ containerId: 'ctr-1', adminMode: false }),
        ]);
        done();
      });
  });

  it('reloads the history of the selected container on a new range', (done) => {
    state = { ...state, selected: { type: 'container', id: 'ctr-1' } };
    actions$ = of(setStatsHistoryRange({ range: '7d', adminMode: false }));
    run(reloadStatsHistoryOnRange$).subscribe((action) => {
      expect(action).toEqual(loadStatsHistory({ containerId: 'ctr-1', adminMode: false }));
      done();
    });
  });

  it('requests history for the selected range', (done) => {
    state = { ...state, statsHistoryRange: '24h' };
    actions$ = of(loadStatsHistory({ containerId: 'ctr-1' }));
    run(loadContainerManagerStatsHistory$).subscribe(() => {
      expect(service['getStatsHistory']).toHaveBeenCalledWith('sub-1', 'item-1', 'ctr-1', false, '24h');
      done();
    });
  });

  it('runs container actions and removals', (done) => {
    const response = { action: 'stop', resourceType: 'container', resourceId: 'ctr-1', performedAt: 'now' } as const;

    service['runContainerAction'].mockReturnValue(of(response));
    actions$ = of(runContainerAction({ containerId: 'ctr-1', action: 'stop' }));
    run(runContainerManagerContainerAction$).subscribe((action) => {
      expect(action).toEqual(resourceActionSuccess({ response }));
      expect(service['runContainerAction']).toHaveBeenCalledWith('sub-1', 'item-1', 'ctr-1', 'stop', false);
      done();
    });
  });

  it('reports refused removals', (done) => {
    service['removeResource'].mockReturnValue(throwError(() => ({ error: { message: 'volume is in use' } })));
    actions$ = of(removeResource({ resourceType: 'volume', resourceId: 'shop_data' }));
    run(removeContainerManagerResource$).subscribe((action) => {
      expect(action).toEqual(resourceActionFailure({ error: 'volume is in use' }));
      done();
    });
  });

  it('refreshes the list silently after an action', (done) => {
    actions$ = of(
      resourceActionSuccess({
        response: { action: 'start', resourceType: 'container', resourceId: 'ctr-1', performedAt: 'now' },
      }),
    );
    run(reloadResourcesAfterAction$).subscribe((action) => {
      expect(action).toEqual(loadResources({ silent: true }));
      done();
    });
  });

  it('normalizes errors', () => {
    expect(normalizeContainerManagerError({ error: { message: ['first', 'second'] } })).toBe('first');
    expect(normalizeContainerManagerError(new Error('boom'))).toBe('boom');
    expect(normalizeContainerManagerError(undefined)).toBe('An unexpected error occurred');
  });
});
