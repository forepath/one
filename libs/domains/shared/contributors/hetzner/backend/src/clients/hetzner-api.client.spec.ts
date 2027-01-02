import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { HETZNER_TEST_TOKEN } from '../testing/hetzner.testing';

import { HetznerApiClient } from './hetzner-api.client';

afterEach(() => jest.restoreAllMocks());

describe('HetznerApiClient', () => {
  const api = new HetznerApiClient(HETZNER_TEST_TOKEN, 1);

  it('sends the token and explains errors without it', async () => {
    const requests = fakeHttp(() => ({
      status: 422,
      data: { error: { code: 'invalid_input', message: `bad ${HETZNER_TEST_TOKEN}` } },
    }));

    await expect(api.request('POST', '/servers', { data: {} })).rejects.toMatchObject({
      code: 'invalid_input',
      providerCode: 'invalid_input',
      message: 'Hetzner request failed: bad ***',
    });
    expect(requests[0].config.headers).toEqual({ Authorization: `Bearer ${HETZNER_TEST_TOKEN}` });
  });

  it('joins all pages of a list, within limits', async () => {
    fakeHttp((_method, _url, { params }) => ({
      data: { images: [params.page], meta: { pagination: { next_page: params.page < 3 ? params.page + 1 : null } } },
    }));
    await expect(api.listAll('/images', 'images')).resolves.toEqual([1, 2, 3]);

    const requests = fakeHttp(() => ({ data: { images: [1], meta: { pagination: { next_page: 1 } } } }));

    await expect(api.listAll('/images', 'images')).resolves.toHaveLength(20);
    expect(requests).toHaveLength(20);
  });

  it('waits until an action is done', async () => {
    const states = ['running', 'success'];
    const requests = fakeHttp((method) => ({
      data: { action: { id: 7, status: method === 'POST' ? 'running' : states.shift() } },
    }));

    await api.runAction('/servers/1/actions/change_type', {}, 1000);

    expect(requests).toHaveLength(3);
  });

  it('reports a failed action', async () => {
    fakeHttp(() => ({ data: { action: { id: 7, status: 'error', error: { message: 'no room' } } } }));

    await expect(api.runAction('/servers/1/actions/change_type', {}, 1000)).rejects.toThrow('no room');
  });
});
