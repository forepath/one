import { randomBytes } from 'node:crypto';

import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';
import { waitForTcpPort } from '@forepath/shared/backend/util-tcp-port';

import { DIGITAL_OCEAN_TEST_KEY, DIGITAL_OCEAN_TEST_TOKEN, droplet } from '../testing/digital-ocean.testing';

import { DigitalOceanClient } from './digital-ocean.client';

jest.mock('@forepath/shared/backend/util-tcp-port', () => ({ waitForTcpPort: jest.fn() }));

describe('DigitalOceanClient', () => {
  const warn = jest.fn();
  const client = new DigitalOceanClient({ apiToken: DIGITAL_OCEAN_TEST_TOKEN }, { pollIntervalMs: 1, warn });
  const input = {
    name: 'web',
    region: 'fra1',
    serverType: 's-1vcpu-1gb',
    image: 'ubuntu-26.04',
    userData: '#!/bin/bash\necho hi',
  };
  const callsOf = (requests: Array<{ method: string; url: string }>) =>
    requests.map(({ method, url }) => `${method} ${url.replace('https://api.digitalocean.com/v2', '')}`);

  beforeEach(() => jest.mocked(waitForTcpPort).mockResolvedValue());
  afterEach(() => {
    jest.restoreAllMocks();
    warn.mockClear();
  });

  describe('createServer', () => {
    it('creates a droplet with tags and reports the id', async () => {
      const onServerId = jest.fn(async () => undefined);
      const requests = fakeHttp(() => ({ data: { droplet: { id: 42 } } }));

      await expect(client.createServer({ ...input, labels: { 'managed-by': 'me' }, onServerId })).resolves.toEqual({
        serverId: '42',
      });

      expect(requests).toHaveLength(1);
      expect(requests[0].config.data).toEqual({
        name: 'web',
        region: 'fra1',
        size: 's-1vcpu-1gb',
        image: 'ubuntu-26-04-x64',
        user_data: '#!/bin/bash\necho hi',
        tags: ['managed-by-me'],
      });
      expect(onServerId).toHaveBeenCalledWith('42');
    });

    it('registers a public key only for the creation, also when that fails', async () => {
      const requests = fakeHttp((method, url) =>
        url.endsWith('/account/keys')
          ? { data: { ssh_key: { id: 9 } } }
          : method === 'DELETE'
            ? { status: 500 }
            : { status: 422, data: { message: 'no such size' } },
      );

      await expect(client.createServer({ ...input, sshPublicKey: DIGITAL_OCEAN_TEST_KEY })).rejects.toThrow(
        'no such size',
      );
      expect(callsOf(requests)).toEqual(['POST /account/keys', 'POST /droplets', 'DELETE /account/keys/9']);
      expect(requests[1].config.data.ssh_keys).toEqual([9]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('The temporary SSH key 9 was not removed'));
    });

    it('uses the key that is already in the account', async () => {
      const requests = fakeHttp((method, url) =>
        url.endsWith('/account/keys')
          ? method === 'POST'
            ? { status: 422, data: { message: 'SSH Key is already in use' } }
            : { data: { ssh_keys: [{ id: 5, fingerprint: 'aa:bb', public_key: DIGITAL_OCEAN_TEST_KEY }] } }
          : { data: { droplet: { id: 42 } } },
      );

      for (const sshPublicKey of ['5', 'aa:bb', DIGITAL_OCEAN_TEST_KEY]) {
        await client.createServer({ ...input, sshPublicKey });
        expect(requests.at(-1)?.config.data.ssh_keys).toEqual([5]);
      }
    });

    it('goes on without a key that is not there', async () => {
      const requests = fakeHttp((_method, url) =>
        url.endsWith('/account/keys') ? { data: { ssh_keys: [] } } : { data: { droplet: { id: 42 } } },
      );

      await client.createServer({ ...input, sshPublicKey: 'cc:dd' });
      expect(requests.at(-1)?.config.data).not.toHaveProperty('ssh_keys');

      fakeHttp((_method, url) => (url.endsWith('/account/keys') ? { status: 403 } : { data: { droplet: { id: 42 } } }));
      await expect(client.createServer({ ...input, sshPublicKey: 'cc:dd' })).resolves.toEqual({ serverId: '42' });
      expect(warn).toHaveBeenCalledTimes(2);
    });

    it('finds the new droplet when the answer got lost, never an older one', async () => {
      const old = droplet({ id: 41, created_at: '2020-01-01T00:00:00Z' });

      fakeHttp((method) => (method === 'POST' ? { status: 504 } : { data: { droplets: [old, droplet()] } }));
      await expect(client.createServer(input)).resolves.toEqual({ serverId: '42' });

      fakeHttp((method) => (method === 'POST' ? { status: 504 } : { data: { droplets: [old] } }));
      await expect(client.createServer(input)).rejects.toMatchObject({ code: 'unavailable' });
    });

    it('compresses large user data and refuses what stays too large', async () => {
      const requests = fakeHttp(() => ({ data: { droplet: { id: 42 } } }));

      await client.createServer({ ...input, userData: `#!/bin/bash\n${'echo hello\n'.repeat(9000)}` });
      expect(Buffer.byteLength(requests[0].config.data.user_data)).toBeLessThan(64 * 1024);

      await expect(
        client.createServer({ ...input, userData: `#!/bin/bash\n${randomBytes(80_000).toString('base64')}` }),
      ).rejects.toThrow('exceeds DigitalOcean limit of 65536 bytes');
      expect(requests).toHaveLength(1);
    });

    it('refuses strange images and answers without an id', async () => {
      const requests = fakeHttp(() => ({ data: {} }));

      await expect(client.createServer({ ...input, image: '../x y' })).rejects.toThrow('Invalid image');
      expect(requests).toHaveLength(0);
      await expect(client.createServer(input)).rejects.toThrow('DigitalOcean returned no droplet id');
    });
  });

  it('accepts that a deleted droplet is gone, but no other problem', async () => {
    fakeHttp(() => ({ status: 404 }));
    await expect(client.deleteServer('42')).resolves.toBeUndefined();

    fakeHttp(() => ({ status: 403 }));
    await expect(client.deleteServer('42')).rejects.toMatchObject({ code: 'forbidden' });
    await expect(client.deleteServer('42/../43')).rejects.toThrow('Invalid droplet id');
  });

  describe('getServer', () => {
    it('describes the droplet', async () => {
      fakeHttp(() => ({ data: { droplet: droplet() } }));

      await expect(client.getServer('42')).resolves.toEqual({
        serverId: '42',
        name: 'web',
        status: 'running',
        providerStatus: 'active',
        publicIp: '1.2.3.4',
        privateIp: '10.0.0.2',
        region: 'fra1',
        serverType: 's-1vcpu-1gb',
        imageRef: 'ubuntu-26-04-x64',
        metadata: {
          region: 'fra1',
          regionName: 'Frankfurt 1',
          osImage: 'ubuntu-26.04',
          osImageName: 'Ubuntu 26.04 (LTS) x64',
        },
      });
    });

    it('copes with droplets that are not ready yet and with own images', async () => {
      fakeHttp(() => ({ data: { droplet: { id: 42, name: 'web', status: 'new', image: { name: 'my-snapshot' } } } }));
      await expect(client.getServer('42')).resolves.toMatchObject({
        status: 'initializing',
        publicIp: '',
        metadata: { osImageName: 'my-snapshot' },
      });

      fakeHttp(() => ({ data: { droplet: { id: 42, name: 'web', status: 'odd', image: null } } }));
      await expect(client.getServer('42')).resolves.toMatchObject({ status: 'unknown', metadata: {} });
    });

    it('reports missing droplets', async () => {
      fakeHttp(() => ({ status: 404 }));
      await expect(client.getServer('42')).rejects.toMatchObject({ code: 'not_found' });

      fakeHttp(() => ({ data: {} }));
      await expect(client.getServer('42')).rejects.toThrow('DigitalOcean returned no droplet');
    });
  });

  it.each([
    ['startServer', 'power_on'],
    ['stopServer', 'power_off'],
    ['restartServer', 'reboot'],
  ] as const)('%s starts %s', async (method, type) => {
    const requests = fakeHttp(() => ({}));

    await client[method]('42');

    expect(callsOf(requests)).toEqual(['POST /droplets/42/actions']);
    expect(requests[0].config.data).toEqual({ type });
  });

  describe('changeServerType', () => {
    /** DigitalOcean with one droplet. */
    const fakeDroplet = (
      status: string,
      options: { startsItself?: boolean; networks?: object; resize?: object; action?: string } = {},
    ) => {
      const state = { status };
      const requests = fakeHttp((method, url, { data }) => {
        if (url.includes('/actions/')) return { data: { action: { id: 1, status: options.action ?? 'completed' } } };

        if (method === 'GET') {
          const answer = { data: { droplet: droplet({ status: state.status, ...(options.networks ?? {}) }) } };

          if (state.status === 'new') state.status = 'active';

          return answer;
        }

        if (data.type === 'shutdown' || data.type === 'power_off') state.status = 'off';

        if (data.type === 'power_on' || (data.type === 'resize' && options.startsItself)) state.status = 'active';

        return data.type === 'resize' && options.resize ? options.resize : { data: { action: { id: 1 } } };
      });
      const actions = () => requests.filter(({ method }) => method === 'POST').map(({ config }) => config.data.type);

      return { state, requests, actions };
    };

    it('shuts the droplet down, keeps its disk and starts it again', async () => {
      const { actions, requests } = fakeDroplet('active');

      await client.changeServerType('42', 's-2vcpu-2gb');

      expect(actions()).toEqual(['shutdown', 'resize', 'power_on']);
      expect(requests.find(({ config }) => config.data?.type === 'resize')?.config.data).toEqual({
        type: 'resize',
        size: 's-2vcpu-2gb',
        disk: false,
      });
      expect(waitForTcpPort).toHaveBeenCalledWith('1.2.3.4', 22, { timeoutMs: 90_000 });
    });

    it('waits for a droplet that is still being created', async () => {
      const { actions } = fakeDroplet('new');

      await client.changeServerType('42', 's-2vcpu-2gb');

      expect(actions()).toEqual(['shutdown', 'resize', 'power_on']);
    });

    it('switches the server off from inside where that works', async () => {
      const { actions, state } = fakeDroplet('active', { startsItself: true });
      const haltGuest = jest.fn(async () => void (state.status = 'off'));

      await client.changeServerType('42', 's-2vcpu-2gb', { haltGuest });

      expect(haltGuest).toHaveBeenCalledWith('1.2.3.4');
      expect(actions()).toEqual(['resize']);
    });

    it('falls back to the API when the server cannot be reached', async () => {
      const { actions } = fakeDroplet('active');

      await client.changeServerType('42', 's-2vcpu-2gb', { haltGuest: () => Promise.reject(new Error('refused')) });

      expect(actions()).toEqual(['shutdown', 'resize', 'power_on']);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('refused'));
    });

    it('does not try it from inside without a public address, and does not wait for SSH', async () => {
      const { actions } = fakeDroplet('active', { networks: { networks: {} } });
      const haltGuest = jest.fn();

      jest.mocked(waitForTcpPort).mockClear();
      await client.changeServerType('42', 's-2vcpu-2gb', { haltGuest });

      expect(haltGuest).not.toHaveBeenCalled();
      expect(actions()).toEqual(['shutdown', 'resize', 'power_on']);
      expect(waitForTcpPort).not.toHaveBeenCalled();
    });

    it('cuts the power when the shutdown is refused', async () => {
      let status = 'active';
      const types: string[] = [];

      fakeHttp((method, url, { data }) => {
        if (url.includes('/actions/')) return { data: { action: { id: 1, status: 'completed' } } };

        if (method === 'GET') return { data: { droplet: droplet({ status }) } };

        types.push(data.type);

        if (data.type === 'shutdown') return { status: 422 };

        status = data.type === 'power_off' ? 'off' : 'active';

        return { data: { action: { id: 1 } } };
      });

      await client.changeServerType('42', 's-2vcpu-2gb');

      expect(types).toEqual(['shutdown', 'power_off', 'resize']);
    });

    it('leaves a droplet off that was off', async () => {
      const { actions } = fakeDroplet('off');

      await client.changeServerType('42', 's-2vcpu-2gb');

      expect(actions()).toEqual(['resize']);
    });

    it('does not fail when SSH takes longer', async () => {
      jest.mocked(waitForTcpPort).mockRejectedValueOnce(new Error('late'));
      fakeDroplet('active');

      await client.changeServerType('42', 's-2vcpu-2gb');

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('late'));
    });

    it('reports a resize that did not happen', async () => {
      fakeDroplet('off', { resize: { data: {} } });
      await expect(client.changeServerType('42', 'x')).rejects.toThrow('no action for the resize');

      fakeDroplet('off', { resize: { status: 422, data: { message: 'size is not available' } } });
      await expect(client.changeServerType('42', 'x')).rejects.toThrow('size is not available');

      fakeDroplet('off', { action: 'errored' });
      await expect(client.changeServerType('42', 'x')).rejects.toThrow('DigitalOcean action 1 failed');
    });
  });

  describe('getMetrics', () => {
    const window = { from: new Date(0), to: new Date(60_000), stepSeconds: 60 };

    it('draws what could be read', async () => {
      const requests = fakeHttp((_method, url) =>
        url.endsWith('/load_1') ? { data: { data: { result: [{ values: [[30, '0.5']] }] } } } : { status: 404 },
      );

      await expect(client.getMetrics('42', window)).resolves.toMatchObject([{ key: 'load' }]);
      expect(requests).toHaveLength(10);
      expect(requests[1].config.params).toEqual({
        host_id: '42',
        start: 0,
        end: 60,
        interface: 'public',
        direction: 'inbound',
      });
    });

    it('reports when nothing could be read', async () => {
      fakeHttp(() => ({ status: 500 }));

      await expect(client.getMetrics('42', window)).rejects.toMatchObject({ code: 'unavailable' });
    });
  });

  it.each([
    [200, 422, 'valid'],
    [200, 200, 'valid'],
    [200, 403, 'read_only'],
    [200, 401, 'rejected'],
    [200, 500, 'unreachable'],
    [401, 0, 'rejected'],
    [500, 0, 'unreachable'],
  ])('checks credentials (read %i, write %i)', async (read, write, expected) => {
    fakeHttp((method) => ({ status: method === 'GET' ? read : write }));

    await expect(client.verifyCredentials()).resolves.toBe(expected);
  });

  it('passes the catalog on', async () => {
    fakeHttp(() => ({ data: {} }));

    await expect(client.listLocations()).resolves.toEqual([]);
    await expect(client.listServerTypes()).resolves.toEqual([]);
    await expect(client.listOsImages()).resolves.toEqual([]);
    await expect(client.checkAvailability('fra1', 'x')).resolves.toMatchObject({ isAvailable: false });
  });
});
