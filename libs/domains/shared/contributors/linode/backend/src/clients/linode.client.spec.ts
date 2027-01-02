import { randomBytes } from 'node:crypto';

import { createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';
import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { LINODE_PROVIDER } from '../contributions/linode.provider';
import { LINODE_TEST_TOKEN, LINODE_TEST_TYPES } from '../testing/linode.testing';

const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ1bW15a2V5ZHVtbXlrZXlkdW1teWtleWR1bW15a2V5 test';
const window = { from: new Date('2026-12-20T00:00:00Z'), to: new Date('2026-12-21T12:00:00Z'), stepSeconds: 300 };

afterEach(() => jest.restoreAllMocks());

describe('LinodeClient', () => {
  const client = createCloudProviderClient(
    LINODE_PROVIDER,
    { LINODE_API_TOKEN: LINODE_TEST_TOKEN },
    { pollIntervalMs: 1 },
  );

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
      if (url.endsWith('/linode/types')) return { data: { data: LINODE_TEST_TYPES } };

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
      if (url.endsWith('/linode/types')) return { data: { data: LINODE_TEST_TYPES } };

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

  it('passes the catalog on', async () => {
    fakeHttp((_method, url) => ({ data: url.endsWith('/availability') ? [] : { data: LINODE_TEST_TYPES } }));

    await expect(client.listServerTypes()).resolves.toHaveLength(2);
    await expect(client.checkAvailability('eu-central', 'g6-nanode-1')).resolves.toEqual({ isAvailable: true });
  });

  it.each([
    ['running', 'running'],
    ['offline', 'off'],
    ['provisioning', 'initializing'],
    ['resizing', 'migrating'],
    ['new_state', 'unknown'],
  ])('maps the status %s to %s and tells public from private addresses', async (providerStatus, status) => {
    fakeHttp(() => ({
      data: { id: 1, label: 'web', status: providerStatus, ipv4: ['192.168.1.2', '203.0.113.5'], image: null },
    }));

    await expect(client.getServer('1')).resolves.toMatchObject({
      serverId: '1',
      name: 'web',
      status,
      providerStatus,
      publicIp: '203.0.113.5',
      privateIp: '192.168.1.2',
      imageRef: undefined,
    });
  });

  it('accepts deleting a missing server, but reports other errors', async () => {
    fakeHttp(() => ({ status: 404 }));
    await expect(client.deleteServer('1')).resolves.toBeUndefined();
    fakeHttp(() => ({ status: 500 }));
    await expect(client.deleteServer('1')).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('shows empty charts while a new server has no statistics', async () => {
    fakeHttp(() => ({ status: 400, data: { errors: [{ reason: 'Stats are unavailable' }] } }));
    expect((await client.getMetrics('1', window)).every(({ series }) => series.every((s) => !s.points.length))).toBe(
      true,
    );
    fakeHttp(() => ({ status: 401 }));
    await expect(client.getMetrics('1', window)).rejects.toMatchObject({ code: 'credentials' });
  });

  it('refuses unknown server types before it stops anything', async () => {
    const requests = fakeHttp(() => ({ data: { data: LINODE_TEST_TYPES } }));

    await expect(client.changeServerType('1', 'g1-gpu-1')).rejects.toThrow('Unknown server type g1-gpu-1');
    expect(requests.map(({ method }) => method)).toEqual(['GET']);
  });
});
