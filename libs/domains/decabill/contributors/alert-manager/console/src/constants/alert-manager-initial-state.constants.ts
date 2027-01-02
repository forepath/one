import type { AlertList, AlertManagerState } from '../types/alert-manager-state.types';

export const EMPTY_ALERT_LIST: AlertList<never> = { items: [], total: 0, isLoading: false, error: null };

export const INITIAL_ALERT_MANAGER_STATE: AlertManagerState = {
  service: null,
  adminMode: false,
  overview: null,
  isOverviewLoading: false,
  overviewError: null,
  lists: {
    channels: EMPTY_ALERT_LIST,
    presets: EMPTY_ALERT_LIST,
    services: EMPTY_ALERT_LIST,
    datasets: EMPTY_ALERT_LIST,
    incidents: EMPTY_ALERT_LIST,
  },
  pending: [],
  outcome: null,
};
