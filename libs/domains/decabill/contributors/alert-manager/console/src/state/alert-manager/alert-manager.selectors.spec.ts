import { INITIAL_ALERT_MANAGER_STATE } from '../../constants/alert-manager-initial-state.constants';
import { ALERT_MANAGER_KEY } from '../../constants/alert-manager.constants';
import { OVERVIEW } from '../../testing/alert-manager.testing';

import {
  selectAlertList,
  selectAlertOutcome,
  selectAlertOverview,
  selectAlertOverviewError,
  selectAlertOverviewLoading,
} from './alert-manager.selectors';

describe('alert manager selectors', () => {
  const root = {
    [ALERT_MANAGER_KEY]: {
      ...INITIAL_ALERT_MANAGER_STATE,
      overview: OVERVIEW,
      isOverviewLoading: true,
      overviewError: 'Nope',
    },
  };

  it('reads the service, the lists and the outcome', () => {
    expect(selectAlertOverview(root)).toBe(OVERVIEW);
    expect(selectAlertOverviewLoading(root)).toBe(true);
    expect(selectAlertOverviewError(root)).toBe('Nope');
    expect(selectAlertOutcome(root)).toBeNull();
    expect(selectAlertList('channels')(root)).toBe(INITIAL_ALERT_MANAGER_STATE.lists.channels);
  });
});
