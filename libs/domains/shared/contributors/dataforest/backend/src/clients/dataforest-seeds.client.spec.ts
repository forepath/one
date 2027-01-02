import {
  DATAFOREST_TEST_TOKEN,
  dataforestError,
  fakeDataforest,
  TEST_ACTION,
  TEST_SEED,
  testSeed,
} from '../testing/dataforest.testing';

import { DataforestApiClient } from './dataforest-api.client';
import { DataforestSeedsClient } from './dataforest-seeds.client';

afterEach(() => jest.restoreAllMocks());

describe('DataforestSeedsClient', () => {
  const seeds = new DataforestSeedsClient(new DataforestApiClient(DATAFOREST_TEST_TOKEN), 1);
  const order = { name: 'web' };

  it('repeats a creation with a lost answer under the same key', async () => {
    let attempts = 0;
    const requests = fakeDataforest((request) => {
      if (request !== 'POST /seeds') return undefined;

      attempts++;

      if (attempts === 1) return { status: 504, data: {} };

      return attempts === 2 ? dataforestError(409, 'ERR_IDEMPOTENCY_IN_PROGRESS') : { status: 202, data: testSeed() };
    });

    await expect(seeds.createSeed(order)).resolves.toBe(TEST_SEED);

    const keys = requests
      .filter(({ method }) => method === 'POST')
      .map(({ config }) => config.headers?.['Idempotency-Key']);

    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it.each([
    [503, 'ERR_NO_CAPACITY'],
    [503, 'ERR_NO_IPV4_CAPACITY'],
    [403, 'ERR_QUOTA_EXCEEDED'],
  ])('reports missing capacity at once (%i %s)', async (status, code) => {
    const requests = fakeDataforest((request) =>
      request === 'POST /seeds' ? dataforestError(status, code) : undefined,
    );

    await expect(seeds.createSeed(order)).rejects.toMatchObject({ code: 'capacity', providerCode: code });
    expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1);
  });

  it('waits until a busy server is deleted and accepts missing ones', async () => {
    let deletes = 0;
    let reads = 0;

    fakeDataforest((request) => {
      if (request === `DELETE /seeds/${TEST_SEED}`) {
        return ++deletes < 3 ? dataforestError(409, 'ERR_SEED_BUSY') : { status: 202, data: { id: TEST_ACTION } };
      }

      if (request.includes('/actions/')) return { data: { id: TEST_ACTION, status: 'running' } };

      return request === `GET /seeds/${TEST_SEED}` && ++reads < 3
        ? { data: testSeed({ state: 'processing' }) }
        : undefined;
    });

    await expect(seeds.deleteSeed(TEST_SEED)).resolves.toBeUndefined();
    expect([deletes, reads]).toEqual([3, 3]);
    fakeDataforest();
    await expect(seeds.deleteSeed(TEST_SEED)).resolves.toBeUndefined();
  });

  it('never reports a server as deleted that dataforest kept', async () => {
    fakeDataforest((request) => {
      if (request.startsWith('DELETE')) return { status: 202, data: { id: TEST_ACTION } };

      return request.includes('/actions/') ? { data: { status: 'failed' } } : { data: testSeed() };
    });
    await expect(seeds.deleteSeed(TEST_SEED)).rejects.toThrow('could not delete');
    fakeDataforest((request) =>
      request.startsWith('DELETE') ? dataforestError(409, 'ERR_ACTION_BLOCKED', 'suspended') : undefined,
    );
    await expect(seeds.deleteSeed(TEST_SEED)).rejects.toThrow('suspended');
  });

  it('stops repeating a creation after four attempts', async () => {
    const requests = fakeDataforest(() => ({ status: 503, data: {} }));

    await expect(seeds.createSeed(order)).rejects.toMatchObject({ code: 'unavailable' });
    expect(requests).toHaveLength(4);
  });

  it('refuses an answer without a usable id', async () => {
    fakeDataforest(() => ({ data: { id: '../team' } }));
    await expect(seeds.createSeed(order)).rejects.toThrow('Invalid dataforest server id');
    await expect(seeds.runAction(TEST_SEED, { type: 'seed.start' }, 5)).rejects.toThrow('Invalid dataforest action id');
  });

  describe('runAction', () => {
    it('sends the action again until the server is no longer busy', async () => {
      let attempts = 0;
      const requests = fakeDataforest(() =>
        ++attempts < 3 ? dataforestError(409, 'ERR_SEED_BUSY') : { data: { id: TEST_ACTION } },
      );

      await expect(seeds.runAction(TEST_SEED, { type: 'seed.start' }, 1000)).resolves.toBe(TEST_ACTION);
      expect(requests).toHaveLength(3);
      expect(requests[2].config.data).toEqual({ type: 'seed.start' });
    });

    it('gives up after the time limit and at other errors', async () => {
      fakeDataforest(() => dataforestError(409, 'ERR_SEED_BUSY'));
      await expect(seeds.runAction(TEST_SEED, { type: 'seed.start' }, 5)).rejects.toMatchObject({ code: 'timeout' });
      fakeDataforest(() => dataforestError(409, 'ERR_ACTION_BLOCKED'));
      await expect(seeds.runAction(TEST_SEED, { type: 'seed.start' }, 1000)).rejects.toMatchObject({
        providerCode: 'ERR_ACTION_BLOCKED',
      });
    });
  });

  it('waits for the end of a plan change', async () => {
    const states = ['queued', 'running', 'completed'];
    const requests = fakeDataforest(() => ({ data: { status: states.shift() } }));

    await seeds.waitForResize(TEST_SEED, TEST_ACTION, 'big');
    expect(requests).toHaveLength(3);
  });

  it.each([
    ['canceled', 'capacity', 'no capacity for big'],
    ['failed', 'failed', 'could not change the server to big'],
  ])('reports a %s plan change', async (status, code, text) => {
    fakeDataforest(() => ({ data: { status } }));

    const failure = await seeds.waitForResize(TEST_SEED, TEST_ACTION, 'big').catch((thrown: Error) => thrown);

    expect(failure).toMatchObject({ code });
    expect((failure as Error).message).toContain(text);
  });

  it('reads servers and actions only with checked ids', async () => {
    const requests = fakeDataforest((request) => ({
      data: request.includes('/actions/') ? { status: 'running' } : testSeed(),
    }));

    await expect(seeds.fetchSeed(TEST_SEED)).resolves.toMatchObject({ id: TEST_SEED });
    await expect(seeds.fetchAction(TEST_SEED, TEST_ACTION)).resolves.toEqual({ status: 'running' });
    expect(seeds.seedPath(TEST_SEED)).toBe(`/seeds/${TEST_SEED}`);
    requests.length = 0;
    await expect(seeds.fetchSeed('..')).rejects.toThrow('Invalid server id');
    await expect(seeds.fetchAction(TEST_SEED, '..')).rejects.toThrow('Invalid dataforest action id');
    expect(requests).toHaveLength(0);
    fakeDataforest(() => ({ data: '' }));
    await expect(seeds.fetchSeed(TEST_SEED)).rejects.toThrow('returned no server');
  });
});
