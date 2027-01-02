import { randomBytes } from 'node:crypto';

import { createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';

import { DATAFOREST_PROVIDER } from '../contributions/dataforest.provider';
import {
  DATAFOREST_TEST_PROJECT,
  DATAFOREST_TEST_TOKEN,
  dataforestError,
  fakeDataforest,
  TEST_ACTION,
  TEST_DEBIAN,
  TEST_SEED,
  TEST_SSH_KEY,
  testSeed,
} from '../testing/dataforest.testing';

const credentials = { DATAFOREST_API_TOKEN: DATAFOREST_TEST_TOKEN, DATAFOREST_PROJECT_ID: DATAFOREST_TEST_PROJECT };

afterEach(() => jest.restoreAllMocks());

describe('DataforestClient', () => {
  const client = createCloudProviderClient(DATAFOREST_PROVIDER, credentials, { pollIntervalMs: 1 });
  const input = {
    name: 'My Server_1',
    region: 'fra01',
    serverType: 'entry-c1-m2-s20',
    image: 'debian-13',
    userData: '#!/bin/bash\necho hi',
    sshPublicKey: TEST_SSH_KEY,
  };

  it('needs a token and a well-formed project ID', () => {
    expect(() =>
      createCloudProviderClient(DATAFOREST_PROVIDER, { DATAFOREST_API_TOKEN: DATAFOREST_TEST_TOKEN }),
    ).toThrow('DATAFOREST_PROJECT_ID is not set');
    expect(() =>
      createCloudProviderClient(DATAFOREST_PROVIDER, { ...credentials, DATAFOREST_PROJECT_ID: '../team' }),
    ).toThrow('Invalid dataforest project ID');
  });

  it('creates a server in the project with key, address and plain user data', async () => {
    const created: string[] = [];
    const requests = fakeDataforest((request) =>
      request === 'POST /seeds' ? { status: 202, data: testSeed() } : undefined,
    );

    await expect(client.createServer({ ...input, onServerId: async (id) => void created.push(id) })).resolves.toEqual({
      serverId: TEST_SEED,
    });

    const order = requests.find(({ method }) => method === 'POST');

    expect(order?.config.data).toEqual({
      name: 'my-server-1',
      project_id: DATAFOREST_TEST_PROJECT,
      location: 'fra01',
      plan: 'lines/entry/models/entry-c1-m2-s20',
      source: { type: 'image', ref: TEST_DEBIAN },
      ssh_keys: [TEST_SSH_KEY],
      enable_ipv4: true,
      backups: false,
      user_data: input.userData,
    });
    expect(order?.config.headers?.['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(created).toEqual([TEST_SEED]);
  });

  it('accepts the creation action as answer and always sets a login', async () => {
    const requests = fakeDataforest((request) =>
      request === 'POST /seeds'
        ? { data: { id: TEST_ACTION, type: 'seed.create', resource_type: 'seed', resource_id: TEST_SEED } }
        : undefined,
    );

    await expect(
      client.createServer({ ...input, name: 'a', image: TEST_DEBIAN, sshPublicKey: undefined }),
    ).resolves.toEqual({
      serverId: TEST_SEED,
    });

    const body = requests.find(({ method }) => method === 'POST')?.config.data;

    expect(body.name).toBe('server-a');
    expect(body.ssh_keys).toEqual([expect.stringMatching(/^ssh-rsa /)]);
  });

  it('sends large scripts self-extracting and refuses what does not fit before ordering', async () => {
    const requests = fakeDataforest((request) =>
      request === 'POST /seeds' ? { status: 202, data: testSeed() } : undefined,
    );

    await client.createServer({ ...input, userData: `#!/bin/bash\n${'echo line\n'.repeat(9_000)}` });

    const userData = requests.find(({ method }) => method === 'POST')?.config.data.user_data;

    expect(userData).toMatch(/^#!\/bin\/bash\n# Compressed user data/);
    expect(userData.length).toBeLessThan(32_768);
    requests.length = 0;

    for (const tooLarge of [
      `#!/bin/bash\n# ${randomBytes(30_000).toString('base64')}`,
      `#cloud-config\n# ${'x'.repeat(40_000)}`,
    ]) {
      await expect(client.createServer({ ...input, userData: tooLarge })).rejects.toThrow('32768');
    }

    expect(requests).toHaveLength(0);
  });

  it('refuses unknown server types, images and malformed input', async () => {
    const requests = fakeDataforest();

    await expect(client.createServer({ ...input, serverType: 'nope' })).rejects.toThrow('does not offer nope');
    await expect(client.createServer({ ...input, image: 'debian-1' })).rejects.toThrow('no image debian-1');
    requests.length = 0;
    await expect(client.createServer({ ...input, region: '../team' })).rejects.toThrow('Invalid region');
    await expect(client.createServer({ ...input, serverType: '../x' })).rejects.toThrow('Invalid server type');
    await expect(client.getServer('../team')).rejects.toThrow('Invalid server id');
    await expect(client.deleteServer('..')).rejects.toThrow('Invalid server id');
    expect(requests).toHaveLength(0);
  });

  it.each([
    [{}, 'running'],
    [{ state: 'stopped' }, 'off'],
    [{ state: 'processing' }, 'initializing'],
    [{ state: 'processing', active_action: { type: 'seed.resize' } }, 'migrating'],
    [{ state: 'processing', active_action: { type: 'seed.destroy' } }, 'deleting'],
    [{ state: 'suspended' }, 'unknown'],
    [{ state: 'error' }, 'unknown'],
  ])('maps the state %j to %s', async (extra, status) => {
    fakeDataforest((request) => (request === `GET /seeds/${TEST_SEED}` ? { data: testSeed(extra) } : undefined));

    await expect(client.getServer(TEST_SEED)).resolves.toMatchObject({
      serverId: TEST_SEED,
      status,
      publicIp: '203.0.113.70',
      region: 'fra01',
      serverType: 'entry-c1-m2-s20',
      imageRef: TEST_DEBIAN,
    });
  });

  it('treats deleted servers as missing', async () => {
    fakeDataforest((request) =>
      request === `GET /seeds/${TEST_SEED}` ? { data: testSeed({ state: 'deleted' }) } : undefined,
    );

    await expect(client.getServer(TEST_SEED)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('shuts down first and cuts the power only when that fails', async () => {
    const run = async (shutdownWorks: boolean) => {
      const actions: string[] = [];

      fakeDataforest((request, config) => {
        if (request === `POST /seeds/${TEST_SEED}/actions`) {
          actions.push(config.data.type);

          return { status: 202, data: { id: TEST_ACTION } };
        }

        if (request.includes('/actions/')) return { data: { status: shutdownWorks ? 'running' : 'failed' } };

        return { data: testSeed({ state: shutdownWorks && actions.length ? 'stopped' : 'running' }) };
      });
      await client.stopServer(TEST_SEED);

      return actions;
    };

    expect(await run(true)).toEqual(['seed.shutdown']);
    expect(await run(false)).toEqual(['seed.shutdown', 'seed.stop']);
  });

  it('starts and restarts, waiting for a running action', async () => {
    const actions: string[] = [];
    let busy = true;

    fakeDataforest((request, config) => {
      if (request === `POST /seeds/${TEST_SEED}/actions`) {
        if (busy) {
          busy = false;

          return dataforestError(409, 'ERR_SEED_BUSY');
        }

        actions.push(config.data.type);

        return { status: 202, data: { id: TEST_ACTION } };
      }

      return { data: testSeed({ state: 'stopped' }) };
    });
    await client.startServer(TEST_SEED);
    await client.restartServer(TEST_SEED);
    expect(actions).toEqual(['seed.start', 'seed.reboot']);
  });

  describe('changeServerType', () => {
    const resize = (status: string) => {
      const plans: string[] = [];

      fakeDataforest((request, config) => {
        if (request.endsWith('/upgrade-plans')) {
          return {
            data: {
              lines: [
                {
                  plans: [
                    { slug: 'lines/basic/models/basic-c8-m16-s240', is_available: true },
                    { slug: 'lines/entry/models/small', is_available: false },
                  ],
                },
              ],
            },
          };
        }

        if (request.startsWith('POST')) {
          plans.push(config.data.plan);

          return { status: 202, data: { id: TEST_ACTION } };
        }

        return { data: request.includes('/actions/') ? { status } : testSeed() };
      });

      return plans;
    };

    it('upgrades and waits for the end', async () => {
      const plans = resize('completed');

      await client.changeServerType(TEST_SEED, 'basic-c8-m16-s240');
      await client.changeServerType(TEST_SEED, 'entry-c1-m2-s20');
      expect(plans).toEqual(['lines/basic/models/basic-c8-m16-s240']);
    });

    it('refuses plans the server cannot change to and reports a canceled change', async () => {
      const plans = resize('canceled');

      await expect(client.changeServerType(TEST_SEED, 'small')).rejects.toThrow('cannot change');
      expect(plans).toEqual([]);
      await expect(client.changeServerType(TEST_SEED, 'basic-c8-m16-s240')).rejects.toMatchObject({ code: 'capacity' });
    });
  });

  it('converts metrics and keeps the window', async () => {
    const now = Date.now();
    const requests = fakeDataforest(() => ({
      data: {
        samples: [
          { eventtime_unix_ms: now - 60_000, cpu_pct: 5, mem_pct: 40, net_in_mbps: 2, disk_read_mibps: 1 },
          { eventtime_unix_ms: now - 2 * 86_400_000, cpu_pct: 99 },
        ],
      },
    }));
    const charts = await client.getMetrics(TEST_SEED, {
      from: new Date(now - 3_600_000 * 5),
      to: new Date(now),
      stepSeconds: 300,
    });

    expect(requests[0].config.params).toEqual({ mode: '24h', sample_step_seconds: 300 });
    expect(charts.map(({ key, series }) => [key, series[0].points])).toEqual([
      ['cpu', [[now - 60_000, 5]]],
      ['memory', [[now - 60_000, 40]]],
      ['network-bandwidth', [[now - 60_000, 2_000_000]]],
      ['disk-bandwidth', [[now - 60_000, 1_048_576]]],
    ]);
  });

  it.each([
    ['valid', { status: 'ready', projects: [{ id: DATAFOREST_TEST_PROJECT }] }, dataforestError(422, 'ERR_VALIDATION')],
    [
      'read_only',
      { status: 'ready', projects: [{ id: DATAFOREST_TEST_PROJECT }] },
      dataforestError(403, 'ERR_FORBIDDEN'),
    ],
    [
      'read_only',
      { status: 'new', projects: [{ id: DATAFOREST_TEST_PROJECT }] },
      dataforestError(422, 'ERR_VALIDATION'),
    ],
    ['rejected', { status: 'ready', projects: [{ id: TEST_SEED }] }, dataforestError(422, 'ERR_VALIDATION')],
    [
      'unreachable',
      { status: 'ready', projects: [{ id: DATAFOREST_TEST_PROJECT }] },
      dataforestError(500, 'ERR_INTERNAL'),
    ],
  ])('checks credentials without creating anything: %s', async (expected, team, order) => {
    const requests = fakeDataforest((request) => (request === 'GET /team' ? { data: team } : order));

    await expect(client.verifyCredentials()).resolves.toBe(expected);
    expect(
      requests.filter(({ method }) => method === 'POST').every(({ config }) => !Object.keys(config.data).length),
    ).toBe(true);
  });

  it('rejects unknown tokens', async () => {
    fakeDataforest(() => dataforestError(401, 'ERR_UNAUTHORIZED'));
    await expect(client.verifyCredentials()).resolves.toBe('rejected');
  });

  it('passes the catalog on', async () => {
    fakeDataforest();

    await expect(client.listLocations()).resolves.toHaveLength(1);
    await expect(client.listServerTypes({ region: 'fra01' })).resolves.toHaveLength(2);
    await expect(client.listOsImages()).resolves.toHaveLength(3);
    await expect(client.checkAvailability('fra01', 'entry-c1-m2-s20')).resolves.toEqual({ isAvailable: true });
  });
});
