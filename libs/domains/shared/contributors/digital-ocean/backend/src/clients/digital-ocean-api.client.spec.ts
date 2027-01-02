import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { DIGITAL_OCEAN_TEST_TOKEN } from '../testing/digital-ocean.testing';

import { DigitalOceanApiClient } from './digital-ocean-api.client';

afterEach(() => jest.restoreAllMocks());

describe('DigitalOceanApiClient', () => {
  const api = new DigitalOceanApiClient(DIGITAL_OCEAN_TEST_TOKEN, 1);

  it('sends the token and explains errors without it', async () => {
    const requests = fakeHttp(() => ({
      status: 422,
      data: { id: 'unprocessable_entity', message: `bad ${DIGITAL_OCEAN_TEST_TOKEN}` },
    }));

    await expect(api.request('GET', '/account')).rejects.toMatchObject({
      code: 'invalid_input',
      providerCode: 'unprocessable_entity',
      message: 'DigitalOcean request failed: bad ***',
    });
    expect(requests[0].config.headers).toEqual({ Authorization: `Bearer ${DIGITAL_OCEAN_TEST_TOKEN}` });

    fakeHttp(() => ({ status: 502, data: undefined }));
    await expect(api.request('GET', '/account')).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('joins all pages of a list, within limits', async () => {
    fakeHttp((_method, _url, { params }) => ({
      data: { sizes: [params.page], links: { pages: params.page < 3 ? { next: 'x' } : {} } },
    }));
    await expect(api.listAll('/sizes', 'sizes')).resolves.toEqual([1, 2, 3]);

    fakeHttp(() => ({ data: { sizes: [1], links: { pages: { next: 'x' } } } }));
    await expect(api.listAll('/sizes', 'sizes')).resolves.toHaveLength(20);

    fakeHttp(() => ({}));
    await expect(api.listAll('/sizes', 'sizes')).resolves.toEqual([]);
  });

  it('starts an action and waits for it', async () => {
    const states = ['in-progress', 'completed'];
    const requests = fakeHttp((method) => ({
      data: { action: method === 'POST' ? { id: 7 } : { id: 7, status: states.shift() } },
    }));

    await expect(api.startAction('/droplets/1', { type: 'reboot' })).resolves.toBe(7);
    await api.waitForAction(7, 1000);
    expect(requests).toHaveLength(3);
  });

  it('reports a failed action', async () => {
    fakeHttp(() => ({ data: { action: { id: 7, status: 'errored' } } }));

    await expect(api.waitForAction(7, 1000)).rejects.toThrow('DigitalOcean action 7 failed');
  });
});
