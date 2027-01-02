import type { FpcTableState } from '@forepath/shared/frontend/ui-components';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexLegend,
  ApexResponsive,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';

import type { ContainerManagerResourceRef, ContainerManagerResourceType } from './container-manager.types';

/** The service that the tab belongs to. */
export interface ContainerServiceRef {
  subscriptionId: string;
  itemId: string;
  adminMode: boolean;
}

/** One row of the list of resources, or of a list of related ones in the details. */
export interface ResourceRow {
  ref: ContainerManagerResourceRef;
  title: string;
  meta: string;
  /** Short value on the right (CPU, size). */
  aside: string | null;
  /** Counter at the row end (running / all containers of a compose project). */
  count?: string | null;
  state: FpcTableState | null;
  /** Lower-case text the search matches against. */
  haystack: string;
}

export type ResourceRows = Record<ContainerManagerResourceType, ResourceRow[]>;

export interface ResourceGroup {
  type: ContainerManagerResourceType;
  title: string;
  rows: ResourceRow[];
}

/** Row of the swarm that the server is or can be in. */
export interface SwarmRow {
  title: string;
  meta: string;
  state: FpcTableState | null;
}

export type ContainerStatusKind = 'running' | 'restarting' | 'paused' | 'stopped' | 'unknown';

/** Question before something is stopped, restarted or removed. */
export interface ContainerConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

/** What `apx-chart` needs to draw a history. */
export interface ContainerStatsChart {
  series: ApexAxisChartSeries;
  chart: ApexChart;
  colors: string[];
  stroke: ApexStroke;
  fill: ApexFill;
  dataLabels: ApexDataLabels;
  xaxis: ApexXAxis;
  yaxis: ApexYAxis;
  grid: ApexGrid;
  legend: ApexLegend;
  responsive: ApexResponsive[];
  tooltip?: ApexTooltip;
}
