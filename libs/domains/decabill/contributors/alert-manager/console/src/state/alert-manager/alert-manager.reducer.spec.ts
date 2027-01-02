import { INITIAL_ALERT_MANAGER_STATE } from '../../constants/alert-manager-initial-state.constants';
import { CHANNEL, OVERVIEW } from '../../testing/alert-manager.testing';

import {
  clearAlertLists,
  clearAlertManager,
  clearAlertOutcome,
  enterAlertService,
  loadAlertList,
  loadAlertListFailure,
  loadAlertListSuccess,
  loadAlertOverview,
  loadAlertOverviewFailure,
  loadAlertOverviewSuccess,
  runAlertMutation,
  runAlertMutationFailure,
  runAlertMutationSuccess,
} from './alert-manager.actions';
import { alertManagerReducer } from './alert-manager.reducer';

describe('alertManagerReducer', () => {
  const service = { subscriptionId: 'sub-1', itemId: 'item-1' };
  const reduce = (...actions: Parameters<typeof alertManagerReducer>[1][]) =>
    actions.reduce(alertManagerReducer, INITIAL_ALERT_MANAGER_STATE);
  const run = runAlertMutation({
    requestId: 1,
    mutation: { type: 'deleteRule', service, ruleId: 'rule-1' },
    adminMode: false,
  });

  it('keeps the overview while it is loaded again and after a failure', () => {
    const loaded = [
      enterAlertService({ service, adminMode: true }),
      loadAlertOverview(),
      loadAlertOverviewSuccess({ overview: OVERVIEW }),
    ];

    expect(reduce(...loaded)).toMatchObject({ service, adminMode: true, overview: OVERVIEW, isOverviewLoading: false });
    expect(reduce(...loaded, loadAlertOverview(), loadAlertOverviewFailure({ error: 'Nope' }))).toMatchObject({
      overview: OVERVIEW,
      overviewError: 'Nope',
      isOverviewLoading: false,
    });
    expect(reduce(...loaded, enterAlertService({ service, adminMode: true })).overview).toBeNull();
  });

  it('keeps each list on its own', () => {
    const state = reduce(
      loadAlertList({ request: { kind: 'channels', adminMode: false } }),
      loadAlertListSuccess({ kind: 'presets', items: [1], total: 1 }),
      loadAlertListFailure({ kind: 'presets', error: 'Nope' }),
    );

    expect(state.lists.channels.isLoading).toBe(true);
    expect(state.lists.presets).toEqual({ items: [1], total: 1, isLoading: false, error: 'Nope' });
    expect(alertManagerReducer(state, clearAlertLists({ kinds: ['presets'] })).lists).toEqual({
      ...INITIAL_ALERT_MANAGER_STATE.lists,
      channels: state.lists.channels,
    });
  });

  it('holds an outcome until it was read', () => {
    const done = reduce(run, runAlertMutationSuccess({ requestId: 1, channel: CHANNEL }));

    expect(done).toMatchObject({ pending: [], outcome: { requestId: 1, error: null, channel: CHANNEL } });
    expect(alertManagerReducer(done, clearAlertOutcome({ requestId: 2 })).outcome).not.toBeNull();
    expect(alertManagerReducer(done, clearAlertOutcome({ requestId: 1 })).outcome).toBeNull();
  });

  it('ignores outcomes after the view was closed', () => {
    const state = reduce(run, clearAlertManager(), runAlertMutationSuccess({ requestId: 1, channel: CHANNEL }));

    expect(state).toEqual(INITIAL_ALERT_MANAGER_STATE);
  });

  it('draws the alerts again after a failure, so that a switch goes back', () => {
    const state = reduce(
      loadAlertOverviewSuccess({ overview: OVERVIEW }),
      run,
      runAlertMutationFailure({ requestId: 1, error: 'Nope' }),
    );

    expect(state.outcome).toEqual({ requestId: 1, error: 'Nope', channel: null });
    expect(state.overview).toEqual(OVERVIEW);
    expect(state.overview?.rules[0]).not.toBe(OVERVIEW.rules[0]);
  });
});
