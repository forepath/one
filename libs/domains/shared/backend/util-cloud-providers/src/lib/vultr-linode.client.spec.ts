import { randomBytes } from 'node:crypto';

import { createCloudProviderClient } from './cloud-provider.factory';
import { fakeHttp } from './testing.spec-utils';

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
const VULTR_ID = 'cb676a46-66fd-4dfb-b839-443f2e6c0b60';
const window = { from: new Date('2026-12-20T00:00:00Z'), to: new Date('2026-12-21T12:00:00Z'), stepSeconds: 300 };

afterEach(() => jest.restoreAllMocks());

describe('VultrClient', () => {
  const client = createCloudProviderClient('vultr', { VULTR_API_KEY: 'vultr-secret' }, { pollIntervalMs: 1 });
  const plan = (id: string, extra = {}) => ({
    id,
    vcpu_count: 1,
    ram: 1024,
    disk: 25,
    monthly_cost: 5,
    hourly_cost: 0.007,
    type: 'vc2',
    locations: ['fra', 'sao'],
    location_cost: { sao: { monthly_cost: 7.5, hourly_cost: 0.01 } },
    deploy_ondemand: true,
    ...extra,
  });

  it('lists orderable plans with the price of the region across pages', async () => {
    const requests = fakeHttp((_method, _url, config) =>
      config.params.cursor
        ? { data: { plans: [plan('vc2-2c-2gb', { locations: ['ams'] })], meta: { links: { next: '' } } } }
        : {
            data: {
              plans: [
                plan('vc2-1c-1gb'),
                plan('free', { monthly_cost: 0 }),
                plan('gpu', { type: 'vcg' }),
                plan('reserved', { deploy_ondemand: false }),
              ],
              meta: { links: { next: 'abc' } },
            },
          },
    );

    expect((await client.listServerTypes()).map((type) => [type.id, type.priceMonthly])).toEqual([
      ['vc2-1c-1gb', 5],
      ['vc2-2c-2gb', 5],
    ]);
    expect(await client.listServerTypes({ region: 'sao' })).toEqual([
      expect.objectContaining({ id: 'vc2-1c-1gb', priceMonthly: 7.5, currency: 'USD', memory: 1 }),
    ]);
    expect(requests[0].config).toMatchObject({ maxRedirects: 0, headers: { Authorization: 'Bearer vultr-secret' } });
  });

  it('maps operating systems to canonical distributions', async () => {
    fakeHttp(() => ({
      data: {
        os: [
          { id: 2284, name: 'Ubuntu 24.04 LTS x64', arch: 'x64', family: 'ubuntu' },
          { id: 1869, name: 'Rocky Linux 9 x64', arch: 'x64', family: 'rockylinux' },
          { id: 542, name: 'CentOS 9 Stream x64', arch: 'x64', family: 'centos' },
          { id: 448, name: 'Rocky Linux x64', arch: 'x64', family: 'rockylinux' },
          { id: 1, name: 'Windows 2022', arch: 'x64', family: 'windows' },
        ],
      },
    }));

    expect((await client.listOsImages()).map((os) => [os.distribution, os.version, os.ref])).toEqual([
      ['ubuntu', '24.04', '2284'],
      ['rocky', '9', '1869'],
      ['centos-stream', '9', '542'],
    ]);
  });

  it('creates a server with the root key in the user data', async () => {
    const requests = fakeHttp(() => ({ data: { instance: { id: VULTR_ID } } }));

    await expect(
      client.createServer({
        name: 'My Server_1',
        region: 'fra',
        serverType: 'vc2-1c-1gb',
        image: '2284',
        userData: '#!/bin/bash\necho hi',
        sshPublicKey: KEY,
      }),
    ).resolves.toEqual({ serverId: VULTR_ID });

    const body = requests[0].config.data as Record<string, string>;
    const userData = Buffer.from(body.user_data, 'base64').toString();

    expect(body).toMatchObject({ os_id: 2284, label: 'my-server-1', user_scheme: 'root' });
    expect(userData).toContain('disable_root: false');
    expect(userData).toContain(KEY);
    expect(userData).toContain('text/x-shellscript');
  });

  it('finds a server whose creation answer got lost instead of leaving it behind', async () => {
    let tag = '';
    const created: string[] = [];

    fakeHttp((method, url, config) => {
      if (url.endsWith('/os')) return { data: { os: [] } };

      if (method === 'POST') {
        tag = config.data.tags[0];

        return { status: 504, data: {} };
      }

      return {
        data: {
          instances: [
            { id: 'other', tags: ['x'] },
            { id: VULTR_ID, tags: [tag] },
          ],
        },
      };
    });

    await expect(
      client.createServer({
        name: 'web',
        region: 'fra',
        serverType: 'vc2-1c-1gb',
        image: '2284',
        userData: '#!/bin/sh',
        sshPublicKey: KEY,
        onServerId: async (id) => void created.push(id),
      }),
    ).resolves.toEqual({ serverId: VULTR_ID });
    expect(created).toEqual([VULTR_ID]);
  });

  it('retries the deletion while the server is being installed and accepts missing servers', async () => {
    let attempts = 0;

    fakeHttp((method) => {
      if (method === 'GET') return { data: { instance: { id: VULTR_ID, status: 'pending' } } };

      return ++attempts < 3 ? { status: 400, data: { error: 'Server is currently locked' } } : { status: 204 };
    });
    await client.deleteServer(VULTR_ID);
    expect(attempts).toBe(3);

    fakeHttp(() => ({ status: 404, data: { error: 'Invalid instance' } }));
    await expect(client.deleteServer(VULTR_ID)).resolves.toBeUndefined();
  });

  it.each([
    [{ status: 'pending', power_status: 'running', server_status: 'none' }, 'initializing'],
    [{ status: 'active', power_status: 'running', server_status: 'ok' }, 'running'],
    [{ status: 'active', power_status: 'stopped', server_status: 'ok' }, 'off'],
    [{ status: 'active', power_status: 'running', server_status: 'locked' }, 'migrating'],
  ])('normalises the status %j', async (state, expected) => {
    fakeHttp(() => ({ data: { instance: { id: VULTR_ID, main_ip: '0.0.0.0', ...state } } }));

    await expect(client.getServer(VULTR_ID)).resolves.toMatchObject({ status: expected, publicIp: '' });
  });

  it('only changes to offered upgrades', async () => {
    fakeHttp((_method, url) =>
      url.endsWith('/upgrades')
        ? { data: { upgrades: { plans: ['vc2-2c-4gb'] } } }
        : { data: { instance: { id: VULTR_ID, status: 'active', power_status: 'running', plan: 'vc2-1c-1gb' } } },
    );

    await expect(client.changeServerType(VULTR_ID, 'vc2-1c-0.5gb')).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('rejects ids that could change the request path', async () => {
    const requests = fakeHttp(() => ({}));

    for (const id of ['../account', `${VULTR_ID}/../../account`, 'a?b', '']) {
      await expect(client.deleteServer(id)).rejects.toMatchObject({ code: 'invalid_input' });
    }

    await expect(client.checkAvailability('fra/../x', 'vc2-1c-1gb')).rejects.toMatchObject({ code: 'invalid_input' });
    expect(requests).toHaveLength(0);
  });

  it('never repeats credentials in errors and waits when throttled', async () => {
    let calls = 0;

    fakeHttp(() =>
      ++calls === 1
        ? { status: 429, headers: { 'retry-after': '0.001' } }
        : { status: 401, data: { error: 'Invalid API token vultr-secret' } },
    );

    const error = await client.getServer(VULTR_ID).catch((e: Error) => e);

    expect(calls).toBe(2);
    expect(error).toMatchObject({ code: 'credentials' });
    expect(JSON.stringify(error) + (error as Error).message + (error as Error).stack).not.toContain('vultr-secret');
  });

  it('checks the permissions of the key', async () => {
    fakeHttp(() => ({ data: { account: { acls: ['provisioning', 'subscriptions'] } } }));
    await expect(client.verifyCredentials()).resolves.toBe('valid');
    fakeHttp(() => ({ data: { account: { acls: ['billing'] } } }));
    await expect(client.verifyCredentials()).resolves.toBe('read_only');
    fakeHttp(() => ({ status: 401 }));
    await expect(client.verifyCredentials()).resolves.toBe('rejected');
  });

  it('returns daily traffic of the window', async () => {
    fakeHttp(() => ({
      data: {
        bandwidth: {
          '2026-12-21': { incoming_bytes: 3, outgoing_bytes: 4 },
          '2026-12-20': { incoming_bytes: 1, outgoing_bytes: 2 },
          '2026-12-01': { incoming_bytes: 9, outgoing_bytes: 9 },
        },
      },
    }));

    const [chart] = await client.getMetrics(VULTR_ID, window);

    expect(chart.series[0].points.map(([, value]) => value)).toEqual([1, 3]);
  });
});

describe('LinodeClient', () => {
  const client = createCloudProviderClient('linode', { LINODE_API_TOKEN: 'linode-secret' }, { pollIntervalMs: 1 });
  const types = [
    {
      id: 'g6-nanode-1',
      label: 'Nanode 1GB',
      class: 'nanode',
      disk: 25600,
      memory: 1024,
      vcpus: 1,
      price: { hourly: 0.0075, monthly: 5 },
      region_prices: [{ id: 'br-gru', hourly: 0.0105, monthly: 7 }],
    },
    { id: 'g6-standard-1', label: 'Linode 2GB', class: 'standard', disk: 51200, memory: 2048, vcpus: 1, price: {} },
    { id: 'g1-gpu-1', label: 'GPU', class: 'gpu', disk: 1, memory: 1, vcpus: 1, price: { monthly: 1 } },
  ];

  it('uses regional prices and drops unavailable types', async () => {
    fakeHttp((_method, url) =>
      url.endsWith('/availability')
        ? { data: [{ plan: 'g6-standard-1', available: false }] }
        : { data: { data: types, pages: 1 } },
    );

    expect(await client.listServerTypes({ region: 'br-gru' })).toEqual([
      expect.objectContaining({ id: 'g6-nanode-1', priceMonthly: 7, disk: 25 }),
    ]);
    await expect(client.checkAvailability('br-gru', 'g6-standard-1')).resolves.toMatchObject({ isAvailable: false });
    await expect(client.checkAvailability('br-gru', 'g6-nanode-1')).resolves.toEqual({ isAvailable: true });
  });

  it('keeps only cloud-init images without a Kubernetes suffix', async () => {
    const image = (id: string, extra = {}) => ({
      id,
      label: id,
      deprecated: false,
      capabilities: ['cloud-init'],
      ...extra,
    });

    fakeHttp(() => ({
      data: {
        data: [
          image('linode/ubuntu24.04'),
          image('linode/centos-stream9'),
          image('linode/debian13-kube-v1.37.1'),
          image('linode/ubuntu20.04', { deprecated: true }),
          image('linode/slackware15.0'),
          image('linode/debian12', { capabilities: [] }),
        ],
      },
    }));

    expect((await client.listOsImages()).map((os) => `${os.distribution}-${os.version}`)).toEqual([
      'ubuntu-24.04',
      'centos-stream-9',
    ]);
  });

  it('creates a server without a provider firewall and resolves canonical images', async () => {
    const requests = fakeHttp(() => ({ data: { id: 123 } }));

    await expect(
      client.createServer({
        name: 'web',
        region: 'eu-central',
        serverType: 'g6-nanode-1',
        image: 'alma-9',
        userData: '#!/bin/sh',
        sshPublicKey: KEY,
      }),
    ).resolves.toEqual({ serverId: '123' });
    expect(requests[0].config.data).toMatchObject({
      image: 'linode/almalinux9',
      authorized_keys: [KEY],
      firewall_id: -1,
      interface_generation: 'legacy_config',
    });
  });

  it('creates servers without an SSH key with a key nobody has', async () => {
    const requests = fakeHttp(() => ({ data: { id: 124 } }));
    const input = { name: 'web', region: 'eu-central', serverType: 'g6-nanode-1', image: 'ubuntu-24.04', userData: '' };

    await client.createServer(input);
    await client.createServer({ ...input, sshPublicKey: ' ' });

    const [first, second] = requests.map(
      (request) => (request.config.data as { authorized_keys: string[] }).authorized_keys,
    );

    expect(first).toEqual([expect.stringMatching(/^ssh-rsa AAAAB3NzaC1yc2E[A-Za-z0-9+/=]+$/)]);
    expect(second).not.toEqual(first);
  });

  it('checks the user data limit before creating anything', async () => {
    const requests = fakeHttp(() => ({}));

    await expect(
      client.createServer({
        name: 'web',
        region: 'eu-central',
        serverType: 'g6-nanode-1',
        image: 'ubuntu-24.04',
        userData: randomBytes(50_000).toString('hex'),
        sshPublicKey: KEY,
      }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    expect(requests).toHaveLength(0);
  });

  it('shrinks the disk before a downgrade and starts the server again', async () => {
    let status = 'running';
    let type = 'g6-standard-1';
    let disk = 50_688;
    const requests = fakeHttp((method, url, config) => {
      if (url.endsWith('/linode/types')) return { data: { data: types } };

      if (url.endsWith('/shutdown')) status = 'offline';

      if (url.endsWith('/boot')) status = 'running';

      if (url.endsWith('/disks/7/resize')) disk = (config.data as { size: number }).size;

      if (url.endsWith('/instances/1/resize')) type = (config.data as { type: string }).type;

      if (url.endsWith('/disks')) {
        return {
          data: {
            data: [
              { id: 7, size: disk, status: 'ready', filesystem: 'ext4' },
              { id: 8, size: 512, status: 'ready', filesystem: 'swap' },
            ],
          },
        };
      }

      if (url.endsWith('/disks/7')) return { data: { id: 7, size: disk, status: 'ready' } };

      return method === 'GET' ? { data: { id: 1, status, type } } : { data: {} };
    });

    await client.changeServerType('1', 'g6-nanode-1');
    expect([status, type, disk]).toEqual(['running', 'g6-nanode-1', 25_088]);
    expect(requests.filter((r) => r.method === 'POST').map((r) => r.url.split('/instances/1')[1])).toEqual([
      '/shutdown',
      '/disks/7/resize',
      '/resize',
      '/boot',
    ]);
  });

  it('starts the server again when the data does not fit', async () => {
    let status = 'running';

    fakeHttp((method, url) => {
      if (url.endsWith('/linode/types')) return { data: { data: types } };

      if (url.endsWith('/shutdown')) status = 'offline';

      if (url.endsWith('/boot')) status = 'running';

      if (url.endsWith('/disks')) return { data: { data: [{ id: 7, size: 51_200, filesystem: 'ext4' }] } };

      if (url.endsWith('/disks/7/resize')) return { status: 400, data: { errors: [{ reason: 'Disk too full' }] } };

      return method === 'GET' ? { data: { id: 1, status } } : { data: {} };
    });

    await expect(client.changeServerType('1', 'g6-nanode-1')).rejects.toThrow('Disk too full');
    expect(status).toBe('running');
  });

  it('checks grants and token scopes', async () => {
    fakeHttp((_m, url) => (url.endsWith('/grants') ? { status: 204, data: '' } : { data: { data: [] } }));
    await expect(client.verifyCredentials()).resolves.toBe('valid');
    fakeHttp(() => ({ status: 204, data: '', headers: { 'x-oauth-scopes': 'linodes:read_only' } }));
    await expect(client.verifyCredentials()).resolves.toBe('read_only');
    fakeHttp(() => ({ data: { global: { add_linodes: false } } }));
    await expect(client.verifyCredentials()).resolves.toBe('read_only');
  });

  it('converts statistics to bytes per second', async () => {
    const time = Date.parse('2026-12-20T10:00:00Z');

    fakeHttp(() => ({ data: { data: { cpu: [[time, 12]], netv4: { in: [[time, 800]], out: [] }, io: {} } } }));

    const charts = await client.getMetrics('1', window);

    expect(charts.map((chart) => chart.key)).toEqual(['cpu', 'network-bandwidth']);
    expect(charts[1].series).toEqual([{ key: 'in', label: 'Inbound', points: [[time, 100]] }]);
  });
});

describe('createCloudProviderClient', () => {
  it('needs every credential value and ignores the environment', () => {
    process.env['VULTR_API_KEY'] = 'platform';

    expect(() => createCloudProviderClient('vultr', {})).toThrow('VULTR_API_KEY is not set');
    expect(() => createCloudProviderClient('aws', { AWS_PROVISIONING_ACCESS_KEY_ID: 'x' })).toThrow(
      'AWS_PROVISIONING_SECRET_ACCESS_KEY is not set',
    );

    delete process.env['VULTR_API_KEY'];
  });
});
