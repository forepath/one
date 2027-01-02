import { randomBytes } from 'node:crypto';

import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';
import { waitForTcpPort } from '@forepath/shared/backend/util-tcp-port';

import { HETZNER_TEST_KEY, HETZNER_TEST_TOKEN, hetznerServer } from '../testing/hetzner.testing';

import { HetznerClient } from './hetzner.client';

jest.mock('@forepath/shared/backend/util-tcp-port', () => ({ waitForTcpPort: jest.fn() }));

describe('HetznerClient', () => {
  const warn = jest.fn();
  const client = new HetznerClient({ apiToken: HETZNER_TEST_TOKEN }, { pollIntervalMs: 1, warn });
  const input = {
    name: 'web',
    region: 'fsn1',
    serverType: 'cx23',
    image: 'Ubuntu-26.04',
    userData: '#!/bin/bash\necho hi',
  };
  const callsOf = (requests: Array<{ method: string; url: string }>) =>
    requests.map(({ method, url }) => `${method} ${url.replace('https://api.hetzner.cloud/v1', '')}`);

  beforeEach(() => jest.mocked(waitForTcpPort).mockResolvedValue());
  afterEach(() => {
    jest.restoreAllMocks();
    warn.mockClear();
  });

  describe('createServer', () => {
    it('creates a server with its firewall and labels, and reports the id', async () => {
      const onServerId = jest.fn(async () => undefined);
      const requests = fakeHttp(() => ({ data: { server: { id: 42 } } }));

      await expect(
        client.createServer({ ...input, securityGroupId: '7', labels: { 'managed-by': 'me' }, onServerId }),
      ).resolves.toEqual({ serverId: '42' });

      expect(requests).toHaveLength(1);
      expect(requests[0].config.data).toEqual({
        name: 'web',
        server_type: 'cx23',
        image: 'ubuntu-26.04',
        location: 'fsn1',
        user_data: '#!/bin/bash\necho hi',
        labels: { 'managed-by': 'me', request: expect.any(String) },
        firewalls: [{ firewall: 7 }],
      });
      expect(onServerId).toHaveBeenCalledWith('42');
    });

    it('registers a public key only for the creation', async () => {
      const requests = fakeHttp((_method, url) => ({
        data: url.endsWith('/ssh_keys') ? { ssh_key: { id: 9 } } : { server: { id: 42 } },
      }));

      await client.createServer({ ...input, sshPublicKey: HETZNER_TEST_KEY });

      expect(callsOf(requests)).toEqual(['POST /ssh_keys', 'POST /servers', 'DELETE /ssh_keys/9']);
      expect(requests[1].config.data.ssh_keys).toEqual([9]);
    });

    it('removes the key after a failed creation too', async () => {
      const requests = fakeHttp((method, url) =>
        url.endsWith('/ssh_keys')
          ? { data: { ssh_key: { id: 9 } } }
          : method === 'DELETE'
            ? { status: 500 }
            : { status: 422, data: { error: { message: 'no such type' } } },
      );

      await expect(client.createServer({ ...input, sshPublicKey: HETZNER_TEST_KEY })).rejects.toThrow('no such type');
      expect(callsOf(requests)).toContain('DELETE /ssh_keys/9');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('The temporary SSH key 9 was not removed'));
    });

    it('goes on without a key that cannot be registered', async () => {
      const requests = fakeHttp((_method, url) =>
        url.endsWith('/ssh_keys') ? { status: 409 } : { data: { server: { id: 42 } } },
      );

      await client.createServer({ ...input, sshPublicKey: HETZNER_TEST_KEY });

      expect(requests.at(-1)?.config.data).not.toHaveProperty('ssh_keys');
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('uses a key of the account by its name', async () => {
      const requests = fakeHttp(() => ({ data: { server: { id: 42 } } }));

      await client.createServer({ ...input, sshPublicKey: 'my-key' });

      expect(requests[0].config.data.ssh_keys).toEqual(['my-key']);
    });

    it('finds the server when the answer got lost', async () => {
      const requests = fakeHttp((method) =>
        method === 'POST' ? { status: 504 } : { data: { servers: [hetznerServer()] } },
      );

      await expect(client.createServer(input)).resolves.toEqual({ serverId: '42' });
      expect(requests[1].config.params.label_selector).toBe(`request=${requests[0].config.data.labels.request}`);
    });

    it('compresses large user data and refuses what stays too large', async () => {
      const requests = fakeHttp(() => ({ data: { server: { id: 42 } } }));

      await client.createServer({ ...input, userData: `#!/bin/bash\n${'echo hello\n'.repeat(5000)}` });
      expect(Buffer.byteLength(requests[0].config.data.user_data)).toBeLessThan(32 * 1024);

      await expect(
        client.createServer({ ...input, userData: `#!/bin/bash\n${randomBytes(40_000).toString('base64')}` }),
      ).rejects.toThrow('exceeds Hetzner Cloud limit of 32768 bytes');
      expect(requests).toHaveLength(1);
    });

    it('refuses strange images and answers without an id', async () => {
      const requests = fakeHttp(() => ({ data: {} }));

      await expect(client.createServer({ ...input, image: '../x y' })).rejects.toThrow('Invalid image');
      expect(requests).toHaveLength(0);
      await expect(client.createServer(input)).rejects.toThrow('Hetzner returned no server id');
    });
  });

  describe('deleteServer', () => {
    it('accepts that the server is gone, but no other problem', async () => {
      fakeHttp(() => ({ status: 404 }));
      await expect(client.deleteServer('42')).resolves.toBeUndefined();

      fakeHttp(() => ({ status: 403 }));
      await expect(client.deleteServer('42')).rejects.toMatchObject({ code: 'forbidden' });
      await expect(client.deleteServer('42/../43')).rejects.toThrow('Invalid server id');
    });
  });

  describe('getServer', () => {
    it('describes the server', async () => {
      fakeHttp(() => ({ data: { server: hetznerServer() } }));

      await expect(client.getServer('42')).resolves.toEqual({
        serverId: '42',
        name: 'web',
        status: 'running',
        providerStatus: 'running',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.2',
        region: 'fsn1',
        serverType: 'cx23',
        imageRef: 'ubuntu-26.04',
        metadata: {
          location: 'fsn1',
          locationName: 'Falkenstein',
          datacenter: 'fsn1-dc14',
          osImage: 'ubuntu-26.04',
          osImageName: 'Ubuntu 26.04',
        },
      });
    });

    it('copes with servers that are not ready yet', async () => {
      fakeHttp(() => ({ data: { server: { id: 42, name: 'web', status: 'rebuilding' } } }));
      await expect(client.getServer('42')).resolves.toMatchObject({ publicIp: '', status: 'initializing' });

      fakeHttp(() => ({ data: { server: { id: 42, name: 'web', status: 'new-status' } } }));
      await expect(client.getServer('42')).resolves.toMatchObject({ status: 'unknown', providerStatus: 'new-status' });
    });

    it('reports missing servers', async () => {
      fakeHttp(() => ({ status: 404 }));
      await expect(client.getServer('42')).rejects.toMatchObject({ code: 'not_found' });

      fakeHttp(() => ({ data: {} }));
      await expect(client.getServer('42')).rejects.toThrow('Hetzner returned no server');
    });
  });

  it.each([
    ['startServer', 'poweron'],
    ['stopServer', 'poweroff'],
    ['restartServer', 'reboot'],
  ] as const)('%s calls %s', async (method, action) => {
    const requests = fakeHttp(() => ({}));

    await client[method]('42');

    expect(callsOf(requests)).toEqual([`POST /servers/42/actions/${action}`]);
  });

  describe('changeServerType', () => {
    /** Hetzner with one server. `startsItself`: the server runs again after the change. */
    const fakeServer = (status: string, options: { startsItself?: boolean; ip?: string } = {}) => {
      let current = status;

      return fakeHttp((method, url) => {
        if (url.endsWith('poweroff')) current = 'off';

        if (url.endsWith('poweron')) current = 'running';

        if (url.endsWith('change_type')) {
          if (options.startsItself) current = 'running';

          return { data: { action: { id: 1, status: 'success' } } };
        }

        return method === 'GET'
          ? {
              data: {
                server: hetznerServer({ status: current, public_net: { ipv4: { ip: options.ip ?? '1.2.3.4' } } }),
              },
            }
          : {};
      });
    };
    const actionsOf = (requests: Array<{ method: string; url: string }>) =>
      callsOf(requests)
        .filter((call) => call.startsWith('POST'))
        .map((call) => call.split('/').at(-1));

    it('stops a running server, keeps its disk and starts it again', async () => {
      const requests = fakeServer('running');

      await client.changeServerType('42', 'cx33');

      expect(actionsOf(requests)).toEqual(['poweroff', 'change_type', 'poweron']);
      expect(requests.find(({ url }) => url.endsWith('change_type'))?.config.data).toEqual({
        server_type: 'cx33',
        upgrade_disk: false,
      });
      expect(waitForTcpPort).toHaveBeenCalledWith('1.2.3.4', 22, { timeoutMs: 90_000 });
    });

    it('does not start a server that runs already', async () => {
      const requests = fakeServer('running', { startsItself: true });

      await client.changeServerType('42', 'cx33');

      expect(actionsOf(requests)).toEqual(['poweroff', 'change_type']);
    });

    it('leaves a server off that was off', async () => {
      const requests = fakeServer('off');

      await client.changeServerType('42', 'cx33');

      expect(actionsOf(requests)).toEqual(['change_type']);
    });

    it('does not fail when SSH takes longer or there is no public address', async () => {
      jest.mocked(waitForTcpPort).mockRejectedValueOnce(new Error('late'));
      fakeServer('running');
      await client.changeServerType('42', 'cx33');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('late'));

      jest.mocked(waitForTcpPort).mockClear();
      fakeServer('running', { ip: '' });
      await client.changeServerType('42', 'cx33');
      expect(waitForTcpPort).not.toHaveBeenCalled();
    });

    it('reports why a type is refused', async () => {
      fakeHttp((method) =>
        method === 'GET'
          ? { data: { server: hetznerServer({ status: 'off' }) } }
          : { status: 422, data: { error: { code: 'invalid_server_type', message: 'server type not available' } } },
      );

      await expect(client.changeServerType('42', 'cx99')).rejects.toThrow('server type not available');
    });
  });

  it('reads the charts of a time window', async () => {
    const requests = fakeHttp(() => ({ data: { metrics: { time_series: { cpu: { values: [[1797245940, '5']] } } } } }));

    await expect(
      client.getMetrics('42', { from: new Date(0), to: new Date(60_000), stepSeconds: 60 }),
    ).resolves.toMatchObject([{ key: 'cpu' }]);
    expect(requests[0].config.params).toEqual({
      type: 'cpu,disk,network',
      start: '1970-01-01T00:00:00.000Z',
      end: '1970-01-01T00:01:00.000Z',
      step: 60,
    });
  });

  it.each([
    [200, 422, 'valid'],
    [200, 200, 'valid'],
    [200, 403, 'read_only'],
    [200, 401, 'rejected'],
    [200, 500, 'unreachable'],
    [401, 0, 'rejected'],
    [403, 0, 'rejected'],
    [500, 0, 'unreachable'],
  ])('checks credentials (read %i, write %i)', async (read, write, expected) => {
    fakeHttp((method) => ({ status: method === 'GET' ? read : write }));

    await expect(client.verifyCredentials()).resolves.toBe(expected);
  });

  it('passes the catalog on', async () => {
    fakeHttp((_method, url) => (url.endsWith('/limits') ? { status: 404 } : { data: {} }));

    await expect(client.listLocations()).resolves.toEqual([]);
    await expect(client.listServerTypes()).resolves.toEqual([]);
    await expect(client.listOsImages()).resolves.toEqual([]);
    await expect(client.checkAvailability('fsn1', 'cx23')).resolves.toMatchObject({ isAvailable: false });
  });
});
