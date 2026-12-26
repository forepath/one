/**
 * Drops series and charts without samples. Without any sample at all (a new server) the charts are kept with empty
 * series: the console draws them as empty charts, so users see what will be reported.
 */
export function chartsWithSamples<T extends { series: Array<{ points: unknown[] }> }>(charts: T[]): T[] {
  const filled = charts
    .map((chart) => ({ ...chart, series: chart.series.filter((series) => series.points.length > 0) }))
    .filter((chart) => chart.series.length > 0);

  return filled.length > 0 ? filled : charts;
}
