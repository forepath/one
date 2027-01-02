import { INITIAL_INTERCONNECT } from '../../constants/interconnect-initial-state.constants';
import { DETAIL, LIST, NETWORK_ID, SERVICE_OVERVIEW, SETTLED_DETAIL } from '../../testing/interconnect.testing';
import {
  interconnectDetailNeedsPolling,
  interconnectServiceNeedsPolling,
} from '../../utils/interconnect-polling.utils';

import {
  clearInterconnectFeedback,
  closeInterconnectNetwork,
  enterInterconnectNetworks,
  enterInterconnectService,
  leaveInterconnectService,
  loadInterconnectNetwork,
  loadInterconnectNetworkSuccess,
  loadInterconnectNetworksSuccess,
  loadInterconnectSectionFailure,
  loadInterconnectSectionSuccess,
  loadInterconnectServiceOverviewSuccess,
  openInterconnectNetwork,
  runInterconnectMutation,
  runInterconnectMutationFailure,
  runInterconnectMutationSuccess,
} from './interconnect.actions';
import { interconnectReducer } from './interconnect.reducer';
import {
  selectInterconnectDetailEditable,
  selectInterconnectDetailWritable,
  selectInterconnectReadOnly,
} from './interconnect.selectors';

describe('interconnectReducer', () => {
  const opened = interconnectReducer(
    INITIAL_INTERCONNECT,
    openInterconnectNetwork({ networkId: NETWORK_ID, adminMode: false }),
  );

  it('keeps the list and drops the other area when switching between customer and admin', () => {
    const withList = interconnectReducer(INITIAL_INTERCONNECT, loadInterconnectNetworksSuccess({ list: LIST }));

    expect(interconnectReducer(withList, enterInterconnectNetworks({ adminMode: false })).list).toBe(LIST);
    expect(interconnectReducer(withList, enterInterconnectNetworks({ adminMode: true })).list).toBeNull();
  });

  it('opens a network, ignores stale details and closes it again', () => {
    const loading = interconnectReducer(opened, loadInterconnectNetwork({}));

    expect(loading.detailLoading).toBe(true);
    expect(
      interconnectReducer(loading, loadInterconnectNetworkSuccess({ detail: { ...DETAIL, id: 'other' } })).detail,
    ).toBeNull();

    const loaded = interconnectReducer(loading, loadInterconnectNetworkSuccess({ detail: DETAIL }));

    expect(loaded.detail).toBe(DETAIL);
    expect(loaded.detailLoading).toBe(false);
    // Re-opening the same network keeps the data (no flicker).
    expect(interconnectReducer(loaded, openInterconnectNetwork({ networkId: NETWORK_ID, adminMode: false }))).toBe(
      loaded,
    );
    expect(interconnectReducer(loaded, closeInterconnectNetwork()).detail).toBeNull();
  });

  it('stores sections and their errors', () => {
    const policy = { defaultPolicy: 'deny' as const, rules: [] };
    const withPolicy = interconnectReducer(opened, loadInterconnectSectionSuccess({ section: 'policy', data: policy }));

    expect(withPolicy.sections.policy).toBe(policy);
    expect(
      interconnectReducer(withPolicy, loadInterconnectSectionFailure({ section: 'routing', error: 'nope' }))
        .sectionErrors.routing,
    ).toBe('nope');
  });

  it('tracks the service tab and ignores overviews of another service', () => {
    const entered = interconnectReducer(
      INITIAL_INTERCONNECT,
      enterInterconnectService({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true }),
    );

    expect(entered.service.adminMode).toBe(true);
    expect(
      interconnectReducer(entered, loadInterconnectServiceOverviewSuccess({ overview: SERVICE_OVERVIEW })).service
        .overview,
    ).toBe(SERVICE_OVERVIEW);
    expect(
      interconnectReducer(
        entered,
        loadInterconnectServiceOverviewSuccess({ overview: { ...SERVICE_OVERVIEW, itemId: 'other' } }),
      ).service.overview,
    ).toBeNull();
    expect(interconnectReducer(entered, leaveInterconnectService()).service.itemId).toBeNull();
  });

  it('runs one write at a time and keeps its result / error until consumed', () => {
    const mutation = { type: 'deleteNetwork' as const, networkId: NETWORK_ID };
    const loaded = interconnectReducer(opened, loadInterconnectNetworkSuccess({ detail: DETAIL }));
    const running = interconnectReducer(loaded, runInterconnectMutation({ mutation }));

    expect(running.pending).toBe('deleteNetwork');

    const done = interconnectReducer(
      running,
      runInterconnectMutationSuccess({ mutation, context: 'network', result: null }),
    );

    expect(done.pending).toBeNull();
    expect(done.detail).toBeNull();
    expect(done.lastResult?.mutation).toBe(mutation);
    expect(interconnectReducer(done, clearInterconnectFeedback()).lastResult).toBeNull();

    const failed = interconnectReducer(
      running,
      runInterconnectMutationFailure({ mutation, context: 'network', error: 'Refused' }),
    );

    expect(failed.actionError).toBe('Refused');
    expect(failed.detail).toBe(DETAIL);
  });

  it('applies results that carry the new state (refresh, policy, network update)', () => {
    const entered = interconnectReducer(
      opened,
      enterInterconnectService({ subscriptionId: 'sub-1', itemId: 'item-1' }),
    );
    const refreshed = interconnectReducer(
      entered,
      runInterconnectMutationSuccess({
        mutation: { type: 'serviceRefresh' },
        context: 'service',
        result: SERVICE_OVERVIEW,
      }),
    );

    expect(refreshed.service.overview).toBe(SERVICE_OVERVIEW);

    const policy = { defaultPolicy: 'allow' as const, rules: [] };

    expect(
      interconnectReducer(
        entered,
        runInterconnectMutationSuccess({
          mutation: { type: 'replacePolicy', networkId: NETWORK_ID, rules: [] },
          context: 'network',
          result: policy,
        }),
      ).sections.policy,
    ).toBe(policy);
    expect(
      interconnectReducer(
        entered,
        runInterconnectMutationSuccess({
          mutation: { type: 'updateNetwork', networkId: NETWORK_ID, input: { name: 'New' } },
          context: 'network',
          result: { ...DETAIL, name: 'New' },
        }),
      ).detail?.name,
    ).toBe('New');
  });
});

describe('interconnect selectors', () => {
  it('polls while members settle or links are pending', () => {
    expect(interconnectDetailNeedsPolling(DETAIL)).toBe(true);
    expect(interconnectDetailNeedsPolling(SETTLED_DETAIL)).toBe(false);
    expect(interconnectDetailNeedsPolling(null)).toBe(false);
    expect(
      interconnectDetailNeedsPolling({ ...SETTLED_DETAIL, links: [{ ...SETTLED_DETAIL.links[0], status: 'pending' }] }),
    ).toBe(true);
  });

  it('polls the service tab while tooling installs, the Network Manager gets ready or links are pending', () => {
    // GRE_LINK is pending.
    expect(interconnectServiceNeedsPolling(SERVICE_OVERVIEW)).toBe(true);

    const settled = { ...SERVICE_OVERVIEW, links: [SERVICE_OVERVIEW.links[0]] };

    expect(interconnectServiceNeedsPolling(settled)).toBe(false);
    expect(interconnectServiceNeedsPolling({ ...settled, toolingBusy: true })).toBe(true);
    expect(interconnectServiceNeedsPolling({ ...settled, networkManagerReadiness: 'pending' })).toBe(true);
    expect(
      interconnectServiceNeedsPolling({
        ...settled,
        memberships: [{ ...settled.memberships[0], member: { ...settled.memberships[0].member, status: 'waiting' } }],
      }),
    ).toBe(true);
  });

  it('without a service with Interconnect only the network itself can be changed (admins: everything)', () => {
    const base = { ...INITIAL_INTERCONNECT, detail: { ...DETAIL, serviceRequired: true } };

    expect(selectInterconnectDetailEditable.projector(base)).toBe(true);
    expect(selectInterconnectDetailWritable.projector(base)).toBe(false);
    expect(selectInterconnectDetailWritable.projector({ ...base, adminMode: true })).toBe(true);
    expect(selectInterconnectDetailEditable.projector({ ...base, detail: { ...DETAIL, readOnly: true } })).toBe(false);
  });

  it('is writable for admins and for customers without read-only access', () => {
    const base = { ...INITIAL_INTERCONNECT, detail: DETAIL };

    expect(selectInterconnectDetailWritable.projector(base)).toBe(true);
    expect(selectInterconnectDetailWritable.projector({ ...base, detail: { ...DETAIL, readOnly: true } })).toBe(false);
    expect(
      selectInterconnectDetailWritable.projector({ ...base, adminMode: true, detail: { ...DETAIL, readOnly: true } }),
    ).toBe(true);
    expect(selectInterconnectReadOnly.projector({ ...base, list: { ...LIST, readOnly: true } })).toBe(true);
    expect(selectInterconnectReadOnly.projector({ ...base, adminMode: true, list: { ...LIST, readOnly: true } })).toBe(
      false,
    );
  });
});
