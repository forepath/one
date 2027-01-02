import { datasetKey } from './alert-datasets.utils';

describe('datasetKey', () => {
  it('tells datasets of every kind apart', () => {
    expect(datasetKey({ kind: 'chart', sourceKey: 'hetzner', chartKey: 'iops', seriesKey: 'read' })).toBe(
      'chart:hetzner:iops:read',
    );
    expect(datasetKey({ kind: 'signal', signal: 'load1' })).toBe('signal:load1');
    expect(datasetKey({ kind: 'meter', meterKey: 'traffic', measure: 'value' })).toBe('meter:traffic:value');
  });
});
