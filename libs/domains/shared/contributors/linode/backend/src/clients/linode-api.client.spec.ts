import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { LINODE_TEST_TOKEN } from '../testing/linode.testing';

import { LinodeApiClient } from './linode-api.client';

afterEach(() => jest.restoreAllMocks());

describe('LinodeApiClient', () => {
  const api = new LinodeApiClient(LINODE_TEST_TOKEN);

  it('sends the token with every request', async () => {
    const requests = fakeHttp(() => ({ status: 200, data: { id: 1 } }));

    await expect(api.request('POST', '/x', { data: { a: 1 } })).resolves.toMatchObject({ data: { id: 1 } });
    expect(requests[0].config).toMatchObject({
      method: 'POST',
      url: 'https://api.linode.com/v4/x',
      data: { a: 1 },
      headers: { Authorization: `Bearer ${LINODE_TEST_TOKEN}` },
    });
  });

  it('explains errors without the token', async () => {
    fakeHttp(() => ({
      status: 400,
      data: { errors: [{ field: 'region', reason: `bad ${LINODE_TEST_TOKEN}` }, { reason: 'again' }] },
    }));
    await expect(api.request('GET', '/x')).rejects.toMatchObject({
      code: 'invalid_input',
      message: 'Akamai (Linode) request failed: region: bad ***; again',
    });
  });

  it('joins all pages of a list', async () => {
    const requests = fakeHttp((_method, _url, { params }) => ({ data: { data: [params.page], pages: 3 } }));

    await expect(api.listAll('/x')).resolves.toEqual([1, 2, 3]);
    expect(requests[0].config.params).toEqual({ page: 1, page_size: 500 });
  });

  it('stops after 20 pages and accepts an empty answer', async () => {
    const requests = fakeHttp(() => ({ data: { data: [1], pages: 999 } }));

    await expect(api.listAll('/x')).resolves.toHaveLength(20);
    expect(requests).toHaveLength(20);
    fakeHttp(() => ({}));
    await expect(api.listAll('/x')).resolves.toEqual([]);
  });
});
