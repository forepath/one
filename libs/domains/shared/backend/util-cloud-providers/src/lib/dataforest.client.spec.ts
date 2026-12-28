import { randomBytes } from 'node:crypto';

import type { AxiosRequestConfig } from 'axios';

import { createCloudProviderClient } from './cloud-provider.factory';
import { type FakeResponse, fakeHttp } from './testing.spec-utils';

const TOKEN = 'dataforest-secret-token';
const PROJECT = '550e8400-e29b-41d4-a716-446655440001';
const SEED = '550e8400-e29b-41d4-a716-446655440000';
const ACTION = '660e8400-e29b-41d4-a716-446655440001';
const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
const DEBIAN = 'images/debian/versions/debian-v13';
const credentials = { DATAFOREST_API_TOKEN: TOKEN, DATAFOREST_PROJECT_ID: PROJECT };
const error = (status: number, code: string, message = code, extra = {}): FakeResponse => ({
  status,
  data: { code, message, ...extra },
});
const model = (slug: string, extra = {}) => ({
  slug,
  name: slug,
  cpu: 1,
  memory: 2,
  storage: 20,
  gpu: null,
  is_selectable: true,
  max_price_per_month: '3.0672',
  price_per_hour: '0.004914',
  max_ipv4_price_per_month: '0.5',
  ipv4_price_per_hour: '0.000801',
  capacity: { capacity_status: 'available' },
  ...extra,
});
const image = (slug: string, name: string, versions: object[], extra = {}) => ({
  slug,
  name,
  hardware: 'generic',
  is_selectable: true,
  versions: versions.map((version) => ({
    is_selectable: true,
    os_family: 'linux',
    supports_ssh_keys: true,
    supports_user_data: true,
    ...version,
  })),
  ...extra,
});
const region = {
  slug: 'fra01',
  name: 'Frankfurt 1',
  city: 'Frankfurt',
  country_code: 'DE',
  is_active: true,
  ipv4: { capacity_status: 'available' },
  lines: [
    { slug: 'entry', class: 'shared', models: [model('entry-c1-m2-s20'), model('hidden', { is_selectable: false })] },
    {
      slug: 'basic',
      class: 'shared',
      models: [model('basic-c8-m16-s240', { capacity: { capacity_status: 'insufficient' } })],
    },
    { slug: 'gpu', class: 'gpu', models: [model('gpu-1', { gpu: { count: 1 } })] },
  ],
  images: [
    image('debian', 'Debian', [{ slug: DEBIAN, version: '13', display_name: '13 (Trixie)' }]),
    image('ubuntu', 'Ubuntu', [
      { slug: 'images/ubuntu/versions/ubuntu-v2604', version: 'v2604', display_name: '26.04 LTS' },
      { slug: 'images/ubuntu/versions/ubuntu-old', version: '22.04', is_selectable: false },
    ]),
    image('alma-linux', 'AlmaLinux', [{ slug: 'images/alma-linux/versions/alma-9', version: '9.6' }]),
    image('windows-server', 'Windows', [{ slug: 'images/w/versions/2025', version: '2025', os_family: 'windows' }]),
    image('ubuntu-gpu', 'Ubuntu GPU', [{ slug: 'images/ubuntu-gpu/versions/v2404', version: '24.04' }], {
      hardware: 'gpu',
    }),
  ],
};
const seed = (extra = {}) => ({
  id: SEED,
  name: 'web',
  state: 'running',
  line: 'entry',
  plan: 'entry-c1-m2-s20',
  image_version: DEBIAN,
  location: { slug: 'fra01' },
  ipv4: [{ address: '203.0.113.70', primary_ip: '203.0.113.70' }],
  active_action: null,
  ...extra,
});

/** Answers the catalog; everything else goes to the handler. */
function api(handler: (request: string, config: AxiosRequestConfig) => FakeResponse | undefined = () => undefined) {
  return fakeHttp((method, url, config) => {
    const request = `${method} ${url.replace('https://api.dataforest.net/api/v1/public', '')}`;
    const answer = handler(request, config);

    if (answer) return answer;

    if (request === 'GET /regions') {
      return {
        data: {
          data: [
            { slug: 'fra01', name: 'Frankfurt 1', city: 'Frankfurt', country_code: 'DE', is_active: true },
            { slug: 'old01', is_active: false },
          ],
          meta: { total_pages: 1 },
        },
      };
    }

    return request === 'GET /regions/fra01' ? { data: { data: region } } : error(404, 'ERR_NOT_FOUND');
  });
}

afterEach(() => jest.restoreAllMocks());

describe('DataforestClient', () => {
  const client = createCloudProviderClient('dataforest', credentials, { pollIntervalMs: 1 });
  const input = {
    name: 'My Server_1',
    region: 'fra01',
    serverType: 'entry-c1-m2-s20',
    image: 'debian-13',
    userData: '#!/bin/bash\necho hi',
    sshPublicKey: KEY,
  };

  it('needs a token and a well-formed project ID', () => {
    expect(() => createCloudProviderClient('dataforest', { DATAFOREST_API_TOKEN: TOKEN })).toThrow(
      'DATAFOREST_PROJECT_ID is not set',
    );
    expect(() => createCloudProviderClient('dataforest', { ...credentials, DATAFOREST_PROJECT_ID: '../team' })).toThrow(
      'Invalid dataforest project ID',
    );
  });

  it('lists active regions', async () => {
    const requests = api();

    await expect(client.listLocations()).resolves.toEqual([
      { id: 'fra01', name: 'Frankfurt 1', city: 'Frankfurt', country: 'DE' },
    ]);
    expect(requests[0].config).toMatchObject({ maxRedirects: 0, headers: { Authorization: `Bearer ${TOKEN}` } });
  });

  it('lists server types without GPU at net prices including the IPv4 address', async () => {
    api();

    const types = await client.listServerTypes({ region: 'fra01' });

    expect(types.map(({ id }) => id)).toEqual(['entry-c1-m2-s20', 'basic-c8-m16-s240']);
    expect(types[0]).toMatchObject({
      cores: 1,
      memory: 2,
      disk: 20,
      priceMonthly: 3.5672,
      priceHourly: 0.005715,
      currency: 'EUR',
    });
    await expect(client.listServerTypes()).resolves.toEqual(types);
  });

  it('names no price when the address price is missing', async () => {
    api((request) =>
      request === 'GET /regions/fra01'
        ? {
            data: {
              data: {
                ...region,
                lines: [{ slug: 'entry', models: [model('a', { max_ipv4_price_per_month: undefined })] }],
              },
            },
          }
        : undefined,
    );

    expect((await client.listServerTypes({ region: 'fra01' }))[0].priceMonthly).toBeUndefined();
  });

  it('maps Linux images that take keys and user data', async () => {
    api();

    expect((await client.listOsImages()).map((os) => [os.distribution, os.version, os.ref])).toEqual([
      ['debian', '13', DEBIAN],
      ['ubuntu', '26.04', 'images/ubuntu/versions/ubuntu-v2604'],
      ['alma', '9', 'images/alma-linux/versions/alma-9'],
    ]);
  });

  it('checks the stock of server types and addresses', async () => {
    let ipv4 = 'available';
    const requests = api((request) =>
      request === 'GET /regions/fra01' ? { data: { data: { ...region, ipv4: { capacity_status: ipv4 } } } } : undefined,
    );

    await expect(client.checkAvailability('fra01', 'entry-c1-m2-s20')).resolves.toEqual({ isAvailable: true });
    expect(requests[0].config.params).toMatchObject({ check_availability: 'true' });
    await expect(client.checkAvailability('fra01', 'basic-c8-m16-s240')).resolves.toEqual({
      isAvailable: false,
      reason: 'Server type not available in region',
      availableTypes: ['entry-c1-m2-s20'],
    });
    await expect(client.checkAvailability('fra01', 'nope')).resolves.toMatchObject({ reason: 'Server type not found' });
    ipv4 = 'insufficient';
    await expect(client.checkAvailability('fra01', 'entry-c1-m2-s20')).resolves.toMatchObject({
      isAvailable: false,
      reason: 'No public IPv4 address available in region',
    });
  });

  it('creates a server in the project with key, address and plain user data', async () => {
    const created: string[] = [];
    const requests = api((request) => (request === 'POST /seeds' ? { status: 202, data: seed() } : undefined));

    await expect(client.createServer({ ...input, onServerId: async (id) => void created.push(id) })).resolves.toEqual({
      serverId: SEED,
    });

    const order = requests.find(({ method }) => method === 'POST')!;

    expect(order.config.data).toEqual({
      name: 'my-server-1',
      project_id: PROJECT,
      location: 'fra01',
      plan: 'lines/entry/models/entry-c1-m2-s20',
      source: { type: 'image', ref: DEBIAN },
      ssh_keys: [KEY],
      enable_ipv4: true,
      backups: false,
      user_data: input.userData,
    });
    expect(order.config.headers?.['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(created).toEqual([SEED]);
  });

  it('accepts the creation action as answer and always sets a login', async () => {
    const requests = api((request) =>
      request === 'POST /seeds'
        ? { data: { id: ACTION, type: 'seed.create', resource_type: 'seed', resource_id: SEED } }
        : undefined,
    );

    await expect(client.createServer({ ...input, name: 'a', image: DEBIAN, sshPublicKey: undefined })).resolves.toEqual(
      {
        serverId: SEED,
      },
    );

    const body = requests.find(({ method }) => method === 'POST')!.config.data;

    expect(body.name).toBe('server-a');
    expect(body.ssh_keys).toEqual([expect.stringMatching(/^ssh-rsa /)]);
  });

  it('repeats a creation with a lost answer under the same key', async () => {
    let attempts = 0;
    const requests = api((request) => {
      if (request !== 'POST /seeds') return undefined;

      attempts++;

      if (attempts === 1) return { status: 504, data: {} };

      return attempts === 2 ? error(409, 'ERR_IDEMPOTENCY_IN_PROGRESS') : { status: 202, data: seed() };
    });

    await expect(client.createServer(input)).resolves.toEqual({ serverId: SEED });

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
    const requests = api((request) => (request === 'POST /seeds' ? error(status, code) : undefined));

    await expect(client.createServer(input)).rejects.toMatchObject({ code: 'capacity', providerCode: code });
    expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1);
  });

  it('explains validation errors without the token', async () => {
    api((request) =>
      request === 'POST /seeds'
        ? error(422, 'ERR_VALIDATION', 'Validation failed', { details: [{ field: 'x', message: `bad ${TOKEN}` }] })
        : undefined,
    );

    await expect(client.createServer(input)).rejects.toThrow('dataforest request failed: Validation failed: bad ***');
  });

  it('sends large scripts self-extracting and refuses what does not fit before ordering', async () => {
    const requests = api((request) => (request === 'POST /seeds' ? { status: 202, data: seed() } : undefined));

    await client.createServer({ ...input, userData: `#!/bin/bash\n${'echo line\n'.repeat(9_000)}` });

    const userData = requests.find(({ method }) => method === 'POST')!.config.data.user_data;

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
    const requests = api();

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
    api((request) => (request === `GET /seeds/${SEED}` ? { data: seed(extra) } : undefined));

    await expect(client.getServer(SEED)).resolves.toMatchObject({
      serverId: SEED,
      status,
      publicIp: '203.0.113.70',
      region: 'fra01',
      serverType: 'entry-c1-m2-s20',
      imageRef: DEBIAN,
    });
  });

  it('treats deleted servers as missing', async () => {
    api((request) => (request === `GET /seeds/${SEED}` ? { data: seed({ state: 'deleted' }) } : undefined));

    await expect(client.getServer(SEED)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('waits until a busy server is deleted and accepts missing ones', async () => {
    let deletes = 0;
    let reads = 0;

    api((request) => {
      if (request === `DELETE /seeds/${SEED}`) {
        return ++deletes < 3 ? error(409, 'ERR_SEED_BUSY') : { status: 202, data: { id: ACTION } };
      }

      if (request.includes('/actions/')) return { data: { id: ACTION, status: 'running' } };

      return request === `GET /seeds/${SEED}` && ++reads < 3 ? { data: seed({ state: 'processing' }) } : undefined;
    });

    await expect(client.deleteServer(SEED)).resolves.toBeUndefined();
    expect([deletes, reads]).toEqual([3, 3]);
    api();
    await expect(client.deleteServer(SEED)).resolves.toBeUndefined();
  });

  it('never reports a server as deleted that dataforest kept', async () => {
    api((request) => {
      if (request.startsWith('DELETE')) return { status: 202, data: { id: ACTION } };

      return request.includes('/actions/') ? { data: { status: 'failed' } } : { data: seed() };
    });
    await expect(client.deleteServer(SEED)).rejects.toThrow('could not delete');
    api((request) => (request.startsWith('DELETE') ? error(409, 'ERR_ACTION_BLOCKED', 'suspended') : undefined));
    await expect(client.deleteServer(SEED)).rejects.toThrow('suspended');
  });

  it('shuts down first and cuts the power only when that fails', async () => {
    const run = async (shutdownWorks: boolean) => {
      const actions: string[] = [];

      api((request, config) => {
        if (request === `POST /seeds/${SEED}/actions`) {
          actions.push(config.data.type);

          return { status: 202, data: { id: ACTION } };
        }

        if (request.includes('/actions/')) return { data: { status: shutdownWorks ? 'running' : 'failed' } };

        return { data: seed({ state: shutdownWorks && actions.length ? 'stopped' : 'running' }) };
      });
      await client.stopServer(SEED);

      return actions;
    };

    expect(await run(true)).toEqual(['seed.shutdown']);
    expect(await run(false)).toEqual(['seed.shutdown', 'seed.stop']);
  });

  it('starts and restarts, waiting for a running action', async () => {
    const actions: string[] = [];
    let busy = true;

    api((request, config) => {
      if (request === `POST /seeds/${SEED}/actions`) {
        if (busy) {
          busy = false;

          return error(409, 'ERR_SEED_BUSY');
        }

        actions.push(config.data.type);

        return { status: 202, data: { id: ACTION } };
      }

      return { data: seed({ state: 'stopped' }) };
    });
    await client.startServer(SEED);
    await client.restartServer(SEED);
    expect(actions).toEqual(['seed.start', 'seed.reboot']);
  });

  describe('changeServerType', () => {
    const resize = (status: string) => {
      const plans: string[] = [];

      api((request, config) => {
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

          return { status: 202, data: { id: ACTION } };
        }

        return { data: request.includes('/actions/') ? { status } : seed() };
      });

      return plans;
    };

    it('upgrades and waits for the end', async () => {
      const plans = resize('completed');

      await client.changeServerType(SEED, 'basic-c8-m16-s240');
      await client.changeServerType(SEED, 'entry-c1-m2-s20');
      expect(plans).toEqual(['lines/basic/models/basic-c8-m16-s240']);
    });

    it('refuses plans the server cannot change to and reports a canceled change', async () => {
      const plans = resize('canceled');

      await expect(client.changeServerType(SEED, 'small')).rejects.toThrow('cannot change');
      expect(plans).toEqual([]);
      await expect(client.changeServerType(SEED, 'basic-c8-m16-s240')).rejects.toMatchObject({ code: 'capacity' });
    });
  });

  it('converts metrics and keeps the window', async () => {
    const now = Date.now();
    const requests = api(() => ({
      data: {
        samples: [
          { eventtime_unix_ms: now - 60_000, cpu_pct: 5, mem_pct: 40, net_in_mbps: 2, disk_read_mibps: 1 },
          { eventtime_unix_ms: now - 2 * 86_400_000, cpu_pct: 99 },
        ],
      },
    }));
    const charts = await client.getMetrics(SEED, {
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
    ['valid', { status: 'ready', projects: [{ id: PROJECT }] }, error(422, 'ERR_VALIDATION')],
    ['read_only', { status: 'ready', projects: [{ id: PROJECT }] }, error(403, 'ERR_FORBIDDEN')],
    ['read_only', { status: 'new', projects: [{ id: PROJECT }] }, error(422, 'ERR_VALIDATION')],
    ['rejected', { status: 'ready', projects: [{ id: SEED }] }, error(422, 'ERR_VALIDATION')],
    ['unreachable', { status: 'ready', projects: [{ id: PROJECT }] }, error(500, 'ERR_INTERNAL')],
  ])('checks credentials without creating anything: %s', async (expected, team, order) => {
    const requests = api((request) => (request === 'GET /team' ? { data: team } : order));

    await expect(client.verifyCredentials()).resolves.toBe(expected);
    expect(
      requests.filter(({ method }) => method === 'POST').every(({ config }) => !Object.keys(config.data).length),
    ).toBe(true);
  });

  it('rejects unknown tokens', async () => {
    api(() => error(401, 'ERR_UNAUTHORIZED'));
    await expect(client.verifyCredentials()).resolves.toBe('rejected');
  });
});
