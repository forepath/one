import { createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';
import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { VULTR_PROVIDER } from '../contributions/vultr.provider';

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
const VULTR_ID = 'cb676a46-66fd-4dfb-b839-443f2e6c0b60';
const window = { from: new Date('2026-12-20T00:00:00Z'), to: new Date('2026-12-21T12:00:00Z'), stepSeconds: 300 };

afterEach(() => jest.restoreAllMocks());

describe('VultrClient', () => {
  const client = createCloudProviderClient(VULTR_PROVIDER, { VULTR_API_KEY: 'vultr-secret' }, { pollIntervalMs: 1 });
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
