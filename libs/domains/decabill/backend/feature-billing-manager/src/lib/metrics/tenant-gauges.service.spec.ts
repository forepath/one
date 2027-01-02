const setGauge = jest.fn();
const clearGauge = jest.fn();

jest.mock('@forepath/shared/backend/util-otel', () => ({ clearGauge, setGauge }));
jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({ incrementCounter: jest.fn() }));

import { TenantGaugesService } from './tenant-gauges.service';

describe('TenantGaugesService', () => {
  const gauges = new TenantGaugesService();
  const meter = 'forepath.decabill';

  beforeEach(() => jest.clearAllMocks());

  it('writes a number with and without labels', () => {
    gauges.set('customers', 3, { tenant_id: 'acme' });
    gauges.set('files', 4);

    expect(setGauge.mock.calls).toEqual([
      [meter, 'customers', 3, { tenant_id: 'acme' }],
      [meter, 'files', 4],
    ]);
  });

  it('writes one series per state and adds up unknown ones', () => {
    gauges.setStates('jobs', 'acme', ['queued', 'failed'], { queued: 2, old: 1, older: 4 });

    expect(setGauge.mock.calls.map(([, , value, labels]) => [labels.status, value])).toEqual([
      ['queued', 2],
      ['failed', 0],
      ['other', 5],
    ]);

    gauges.setStates('jobs', 'acme', ['queued'], { queued: 2 }, 'state');

    expect(clearGauge).toHaveBeenCalledWith(meter, 'jobs', { tenant_id: 'acme', state: 'other' });
  });

  it('drops the series of the previous currency', () => {
    gauges.setAmount('open', 10, 'acme', 'EUR');
    gauges.setAmount('open', 10, 'acme', 'EUR');
    expect(clearGauge).not.toHaveBeenCalled();

    gauges.setAmount('open', 9, 'acme', 'CHF');
    expect(clearGauge).toHaveBeenCalledWith(meter, 'open', { tenant_id: 'acme', currency: 'EUR' });
  });
});
