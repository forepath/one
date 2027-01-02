import { describeRateSource } from './exchange-rate.labels';

describe('describeRateSource', () => {
  it('names both sources', () => {
    expect(describeRateSource('ecb')).toBe('ECB');
    expect(describeRateSource('manual')).toBe('Manual');
  });
});
