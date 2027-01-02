import { MeterAggregator } from '../meter-aggregator';

export const METER_AGGREGATORS: MeterAggregator[] = [
  'max',
  'min',
  'avg',
  'first',
  'last',
  'sum',
  'sum_positive_deltas',
];
