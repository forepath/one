import type { MetricChart } from '@forepath/decabill/backend/util-contributor-host';

import { NETWORK_IPS_CHART_BLOCKED, NETWORK_IPS_CHART_EVENTS } from './network-ips.constants';

export const CHART_TITLES = {
  [NETWORK_IPS_CHART_BLOCKED]: 'Blocked addresses',
  [NETWORK_IPS_CHART_EVENTS]: 'Attacks',
};

export const SERIES = {
  current: { key: 'current', label: 'Blocked now' },
  attempts: { key: 'attempts', label: 'Failed attempts' },
  blocks: { key: 'blocks', label: 'New blocks' },
};

/** Charts shown empty until the first collection with IDS / IPS. */
export const PENDING_CHARTS: MetricChart[] = [
  {
    key: NETWORK_IPS_CHART_BLOCKED,
    title: CHART_TITLES[NETWORK_IPS_CHART_BLOCKED],
    unit: 'count',
    series: [{ ...SERIES.current, points: [] }],
  },
  {
    key: NETWORK_IPS_CHART_EVENTS,
    title: CHART_TITLES[NETWORK_IPS_CHART_EVENTS],
    unit: 'count',
    series: [
      { ...SERIES.attempts, points: [] },
      { ...SERIES.blocks, points: [] },
    ],
  },
];
