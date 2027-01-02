import type { Type } from '@angular/core';

/** Horizontal line in a chart, in the unit of the chart. */
export interface ChartLine {
  id: string;
  name: string;
  severity: 'info' | 'warning' | 'danger';
  value: number;
}

/** Chart of the section "Monitoring", as far as a line needs it. */
export interface MonitoringChart {
  key: string;
  unit: string;
  series: readonly { key: string; points: readonly (readonly [time: number, value: number | null])[] }[];
}

/** Lines for the charts of one service. */
export interface ServiceChartLines {
  listMetricLines(source: { sourceType: string; sourceKey: string }, chart: MonitoringChart): readonly ChartLine[];
  /** For the chart of a usage meter. */
  listMeterLines(meter: { key: string; aggregator: string }): readonly ChartLine[];
}

export interface ServiceChartLinesApi {
  /** Asked once for a service. Without an answer the charts stay as they are. */
  loadLines(service: { subscriptionId: string; itemId: string; adminMode: boolean }): Promise<ServiceChartLines>;
}

/** Lines in the charts on the page of a service, for example limits. */
export interface ServiceChartLinesUi {
  /** A service from the state of the contributor. Loaded when charts are shown. */
  readonly load: () => Promise<Type<ServiceChartLinesApi>>;
}
