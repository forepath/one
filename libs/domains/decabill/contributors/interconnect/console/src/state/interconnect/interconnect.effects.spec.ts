import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store } from '@ngrx/store';
import { Observable, of, throwError, toArray } from 'rxjs';

import { INITIAL_INTERCONNECT, INTERCONNECT_POLL_MS } from '../../constants/interconnect-initial-state.constants';
import { INTERCONNECT_FEATURE_KEY } from '../../constants/interconnect.constants';
import { InterconnectService } from '../../services/interconnect.service';
import { DETAIL, LIST, NETWORK_ID, SERVICE_OVERVIEW, SETTLED_DETAIL } from '../../testing/interconnect.testing';
import { type InterconnectState } from '../../types/interconnect-state.types';

import {
  enterInterconnectNetworks,
  enterInterconnectService,
  loadInterconnectNetwork,
  loadInterconnectNetworkFailure,
  loadInterconnectNetworkSuccess,
  loadInterconnectNetworks,
  loadInterconnectNetworksSuccess,
  loadInterconnectSection,
  loadInterconnectSectionSuccess,
  loadInterconnectServiceOverview,
  loadInterconnectServiceOverviewSuccess,
  runInterconnectMutation,
  runInterconnectMutationFailure,
  runInterconnectMutationSuccess,
} from './interconnect.actions';
import {
  loadInterconnectNetwork$,
  loadInterconnectNetworks$,
  loadInterconnectNetworksOnEnter$,
  loadInterconnectSection$,
  loadInterconnectServiceOnEnter$,
  loadInterconnectServiceOverview$,
  pollInterconnectNetwork$,
  pollInterconnectService$,
  reloadInterconnectAfterMutation$,
  runInterconnectMutation$,
} from './interconnect.effects';

describe('interconnectEffects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;
  let state: InterconnectState;
  const run = <T>(effect: (actions: Observable<unknown>) => Observable<T>) =>
    TestBed.runInInjectionContext(() => effect(actions$ as never));

  beforeEach(() => {
    jest.useRealTimers();
    state = {
      ...INITIAL_INTERCONNECT,
      adminMode: true,
      query: { userId: 'user-1' },
      networkId: NETWORK_ID,
      list: LIST,
      service: { ...INITIAL_INTERCONNECT.service, subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false },
    };
    service = {
      listNetworks: jest.fn().mockReturnValue(of(LIST)),
      getNetwork: jest.fn().mockReturnValue(of(DETAIL)),
      getSection: jest.fn().mockReturnValue(of([])),
      getServiceOverview: jest.fn().mockReturnValue(of(SERVICE_OVERVIEW)),
      mutate: jest.fn().mockReturnValue(of(null)),
    };
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$ as Observable<never>),
        { provide: InterconnectService, useValue: service },
        {
          provide: Store,
          useValue: {
            select: jest.fn((selector: (root: unknown) => unknown) =>
              of(selector({ [INTERCONNECT_FEATURE_KEY]: state })),
            ),
          },
        },
      ],
    });
    TestBed.inject(Actions);
  });

  it('loads the list on enter with the area and query of the state', (done) => {
    actions$ = of(enterInterconnectNetworks({ adminMode: true, query: { userId: 'user-1' } }));
    run(loadInterconnectNetworksOnEnter$).subscribe((action) => {
      expect(action).toEqual(loadInterconnectNetworks({ query: { userId: 'user-1' } }));

      actions$ = of(action);
      run(loadInterconnectNetworks$).subscribe((loaded) => {
        expect(service.listNetworks).toHaveBeenCalledWith(true, { userId: 'user-1' });
        expect(loaded).toEqual(loadInterconnectNetworksSuccess({ list: LIST }));
        done();
      });
    });
  });

  it('loads the open network and maps error codes to localized texts', (done) => {
    actions$ = of(loadInterconnectNetwork({}));
    run(loadInterconnectNetwork$).subscribe((action) => {
      expect(service.getNetwork).toHaveBeenCalledWith(NETWORK_ID, true);
      expect(action).toEqual(loadInterconnectNetworkSuccess({ detail: DETAIL }));

      service.getNetwork.mockReturnValue(throwError(() => ({ error: { code: 'INTERCONNECT_READ_ONLY' } })));
      run(loadInterconnectNetwork$).subscribe((failure) => {
        expect(failure).toEqual(
          loadInterconnectNetworkFailure({ error: 'Private networks are read-only for your account.' }),
        );
        done();
      });
    });
  });

  it('loads sections of the open network', (done) => {
    actions$ = of(loadInterconnectSection({ section: 'history' }));
    run(loadInterconnectSection$).subscribe((action) => {
      expect(service.getSection).toHaveBeenCalledWith(NETWORK_ID, 'history', true);
      expect(action).toEqual(loadInterconnectSectionSuccess({ section: 'history', data: [] }));
      done();
    });
  });

  it('loads the service overview with the tab admin mode', (done) => {
    actions$ = of(enterInterconnectService({ subscriptionId: 'sub-1', itemId: 'item-1' }));
    run(loadInterconnectServiceOnEnter$).subscribe((action) => {
      expect(action).toEqual(loadInterconnectServiceOverview({}));

      actions$ = of(action);
      run(loadInterconnectServiceOverview$).subscribe((loaded) => {
        expect(service.getServiceOverview).toHaveBeenCalledWith('sub-1', 'item-1', false);
        expect(loaded).toEqual(loadInterconnectServiceOverviewSuccess({ overview: SERVICE_OVERVIEW }));
        done();
      });
    });
  });

  it('runs writes with the admin mode of their context', (done) => {
    const mutation = { type: 'deleteNetwork' as const, networkId: NETWORK_ID };

    actions$ = of(runInterconnectMutation({ mutation }));
    run(runInterconnectMutation$).subscribe((action) => {
      expect(service.mutate).toHaveBeenCalledWith(mutation, true, { subscriptionId: 'sub-1', itemId: 'item-1' });
      expect(action).toEqual(runInterconnectMutationSuccess({ mutation, context: 'network', result: null }));

      const retry = { type: 'serviceRetry' as const };

      service.mutate.mockReturnValue(throwError(() => ({ error: { message: 'Busy' } })));
      actions$ = of(runInterconnectMutation({ mutation: retry, context: 'service' }));
      run(runInterconnectMutation$).subscribe((failure) => {
        expect(service.mutate).toHaveBeenLastCalledWith(retry, false, { subscriptionId: 'sub-1', itemId: 'item-1' });
        expect(failure).toEqual(runInterconnectMutationFailure({ mutation: retry, context: 'service', error: 'Busy' }));
        done();
      });
    });
  });

  it('sends endpoint pins of a link and localizes the endpoint error codes', (done) => {
    const mutation = {
      type: 'updateLink' as const,
      networkId: NETWORK_ID,
      linkId: 'link-1',
      endpointA: '10.0.0.2',
      endpointB: null,
    };

    service.mutate.mockReturnValue(throwError(() => ({ error: { code: 'INTERCONNECT_ENDPOINT_UNREACHABLE' } })));
    actions$ = of(runInterconnectMutation({ mutation }));
    run(runInterconnectMutation$).subscribe((failure) => {
      expect(service.mutate).toHaveBeenCalledWith(mutation, true, { subscriptionId: 'sub-1', itemId: 'item-1' });
      expect(failure).toEqual(
        runInterconnectMutationFailure({
          mutation,
          context: 'network',
          error:
            'The two ends cannot reach each other over the selected endpoints. Choose addresses of the same family (and in the same private network for private addresses).',
        }),
      );
      done();
    });
  });

  it('reloads the affected views after a write', (done) => {
    state = { ...state, sections: { ...state.sections, policy: { defaultPolicy: 'allow', rules: [] } } };
    actions$ = of(
      runInterconnectMutationSuccess({
        mutation: { type: 'addServerMember', networkId: NETWORK_ID, subscriptionId: 'sub-1', itemId: 'item-1' },
        context: 'network',
        result: null,
      }),
    );
    run(reloadInterconnectAfterMutation$)
      .pipe(toArray())
      .subscribe((actions) => {
        expect(actions).toEqual([
          loadInterconnectServiceOverview({ silent: true }),
          loadInterconnectNetworks({ silent: true }),
          loadInterconnectNetwork({ silent: true }),
          loadInterconnectSection({ section: 'policy', silent: true }),
        ]);
        done();
      });
  });

  it('reloads only the service after a retry and nothing after a refresh', (done) => {
    actions$ = of(
      runInterconnectMutationSuccess({ mutation: { type: 'serviceRetry' }, context: 'service', result: null }),
      runInterconnectMutationSuccess({
        mutation: { type: 'serviceRefresh' },
        context: 'service',
        result: SERVICE_OVERVIEW,
      }),
    );
    run(reloadInterconnectAfterMutation$)
      .pipe(toArray())
      .subscribe((actions) => {
        expect(actions).toEqual([loadInterconnectServiceOverview({ silent: true })]);
        done();
      });
  });

  it('polls a network while members settle (and not when settled)', () => {
    jest.useFakeTimers();

    const emitted: unknown[] = [];

    actions$ = of(
      loadInterconnectNetworkSuccess({ detail: SETTLED_DETAIL }),
      loadInterconnectNetworkSuccess({ detail: DETAIL }),
    );
    run(pollInterconnectNetwork$).subscribe((action) => emitted.push(action));
    jest.advanceTimersByTime(INTERCONNECT_POLL_MS);

    expect(emitted).toEqual([loadInterconnectNetwork({ silent: true })]);
    jest.useRealTimers();
  });

  it('polls the service tab while links are pending', () => {
    jest.useFakeTimers();

    const emitted: unknown[] = [];

    actions$ = of(loadInterconnectServiceOverviewSuccess({ overview: SERVICE_OVERVIEW }));
    run(pollInterconnectService$).subscribe((action) => emitted.push(action));
    jest.advanceTimersByTime(INTERCONNECT_POLL_MS);

    expect(emitted).toEqual([loadInterconnectServiceOverview({ silent: true })]);
    jest.useRealTimers();
  });
});
