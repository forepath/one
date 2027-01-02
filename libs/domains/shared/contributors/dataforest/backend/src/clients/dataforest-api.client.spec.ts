import { DATAFOREST_TEST_TOKEN, dataforestError, fakeDataforest } from '../testing/dataforest.testing';

import { DataforestApiClient } from './dataforest-api.client';

afterEach(() => jest.restoreAllMocks());

describe('DataforestApiClient', () => {
  const api = new DataforestApiClient(DATAFOREST_TEST_TOKEN);

  it('sends the token with every request and keeps other headers', async () => {
    const requests = fakeDataforest(() => ({ data: { ok: true } }));

    await expect(
      api.request('POST', '/x', { data: { a: 1 }, params: { b: 2 }, headers: { C: '3' } }),
    ).resolves.toMatchObject({ data: { ok: true } });
    expect(requests[0].config).toMatchObject({
      url: 'https://api.dataforest.net/api/v1/public/x',
      data: { a: 1 },
      params: { b: 2 },
      headers: { Authorization: `Bearer ${DATAFOREST_TEST_TOKEN}`, Accept: 'application/json', C: '3' },
    });
  });

  it('explains validation errors without the token', async () => {
    fakeDataforest((request) =>
      request === 'POST /seeds'
        ? dataforestError(422, 'ERR_VALIDATION', 'Validation failed', {
            details: [{ field: 'x', message: `bad ${DATAFOREST_TEST_TOKEN}` }],
          })
        : undefined,
    );

    await expect(api.request('POST', '/seeds')).rejects.toThrow(
      'dataforest request failed: Validation failed: bad ***',
    );
  });

  it.each([
    [503, 'ERR_NO_CAPACITY', 'capacity'],
    [403, 'ERR_QUOTA_EXCEEDED', 'capacity'],
    [403, 'ERR_FORBIDDEN', 'forbidden'],
    [503, 'ERR_MAINTENANCE', 'unavailable'],
    [409, 'ERR_SEED_BUSY', 'conflict'],
  ])('turns HTTP %i %s into %s', async (status, providerCode, code) => {
    fakeDataforest(() => dataforestError(status, providerCode));
    await expect(api.request('GET', '/x')).rejects.toMatchObject({ code, providerCode });
  });
});
