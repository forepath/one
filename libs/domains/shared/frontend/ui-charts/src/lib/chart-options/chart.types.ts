export interface FpcChartSeries {
  readonly name: string;
  /** One value for each category. `null` is a gap. */
  readonly data: readonly (number | null)[];
  /** For series with a meaning, such as income and expense. Other series get the next colour. */
  readonly color?: string;
}

export interface FpcChartSlice {
  readonly label: string;
  readonly value: number;
  readonly color?: string;
  /** Replaces the value in the tooltip. */
  readonly tooltip?: string;
}

export type FpcChartLegend = 'top' | 'bottom' | 'none';

export type FpcChartFormat = (value: number) => string;
