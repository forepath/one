import type { MetricChart } from '@forepath/decabill/backend/util-contributor-host';

export const INTERCONNECT_CHART_LINKS_UP = 'interconnect_links_up';
export const INTERCONNECT_CHART_HANDSHAKE_AGE = 'interconnect_handshake_age';
export const INTERCONNECT_CHART_RX = 'interconnect_rx';
export const INTERCONNECT_CHART_TX = 'interconnect_tx';

export const CHART_TITLES = {
  [INTERCONNECT_CHART_LINKS_UP]: 'Interconnect links',
  [INTERCONNECT_CHART_RX]: 'Interconnect received',
  [INTERCONNECT_CHART_TX]: 'Interconnect sent',
  [INTERCONNECT_CHART_HANDSHAKE_AGE]: 'WireGuard handshake age (seconds)',
};
export const emptySeries = (key: string, label: string): { key: string; label: string; points: never[] } => ({
  key,
  label,
  points: [],
});
/** Charts shown empty until the first link reported samples. */
export const PENDING_CHARTS: MetricChart[] = [
  {
    key: INTERCONNECT_CHART_LINKS_UP,
    title: CHART_TITLES[INTERCONNECT_CHART_LINKS_UP],
    unit: 'count',
    series: [emptySeries('up', 'Up'), emptySeries('total', 'Total')],
  },
  ...([INTERCONNECT_CHART_RX, INTERCONNECT_CHART_TX] as const).map(
    (key): MetricChart => ({
      key,
      title: CHART_TITLES[key],
      unit: 'bytes_per_second',
      series: [emptySeries('link', 'Link')],
    }),
  ),
  {
    key: INTERCONNECT_CHART_HANDSHAKE_AGE,
    title: CHART_TITLES[INTERCONNECT_CHART_HANDSHAKE_AGE],
    unit: 'count',
    series: [emptySeries('link', 'Link')],
  },
];
