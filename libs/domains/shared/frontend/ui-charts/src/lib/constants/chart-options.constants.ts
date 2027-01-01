import { FPC_CHART_GRID, FPC_CHART_RESPONSIVE } from '@forepath/shared/frontend/ui-components';
import type { ApexDataLabels, ApexGrid, ApexResponsive } from 'ng-apexcharts';

export const CHART_HEIGHT = 240;

/** ApexCharts adds this to the height of its element. */
export const CHART_SPACING = 15;

/** An empty chart draws this many places without values. */
export const EMPTY_CHART_CATEGORIES = 6;

export const MAX_TICKS = 6;

/** A horizontal bar with its space, and the axis below all bars. */
export const BAR_ROW_HEIGHT = 34;
export const BAR_AXIS_HEIGHT = 60;
export const MIN_BAR_CHART_HEIGHT = 220;

export const NO_DATA_LABELS: ApexDataLabels = { enabled: false };
export const GRID: ApexGrid = FPC_CHART_GRID;
export const RESPONSIVE: ApexResponsive[] = FPC_CHART_RESPONSIVE;
