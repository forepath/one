import { recordSharedCounter } from '@forepath/shared/backend/util-otel';

import { countLocationRequest } from './provider-location-fetch';

jest.mock('@forepath/shared/backend/util-otel', () => ({ recordSharedCounter: jest.fn() }));

describe('countLocationRequest', () => {
  it('passes the answer on and counts it', async () => {
    await expect(countLocationRequest('acme', async () => ['x1'])).resolves.toEqual(['x1']);
    expect(recordSharedCounter).toHaveBeenCalledWith('provisioning_geography.catalog_fetch_total', {
      provider: 'acme',
      outcome: 'success',
    });
  });

  it('passes errors on and counts them', async () => {
    await expect(countLocationRequest('acme', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(recordSharedCounter).toHaveBeenLastCalledWith('provisioning_geography.catalog_fetch_total', {
      provider: 'acme',
      outcome: 'failed',
    });
  });
});
