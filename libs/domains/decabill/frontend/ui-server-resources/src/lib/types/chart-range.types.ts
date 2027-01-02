/** Time ranges that the history of a server can be read for. */
export type MetricRange = '1h' | '24h' | '7d' | '30d';

/** Time ranges of chart sections: the metric ranges plus 12 months (monthly values, e.g. usage meters). */
export type ChartRange = MetricRange | '12m';
