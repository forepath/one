import { fakeHttp } from '@forepath/shared/backend/util-cloud-providers/testing';

import { LINODE_TEST_TOKEN } from '../testing/linode.testing';

import { LinodeApiClient } from './linode-api.client';
import { LinodeInstancesClient } from './linode-instances.client';

afterEach(() => jest.restoreAllMocks());

describe('LinodeInstancesClient', () => {
  const instances = new LinodeInstancesClient(new LinodeApiClient(LINODE_TEST_TOKEN), 1);

  describe('createInstance', () => {
    it('returns the id as text', async () => {
      const requests = fakeHttp(() => ({ data: { id: 123 } }));

      await expect(instances.createInstance({ label: 'web-1' })).resolves.toBe('123');
      expect(requests).toMatchObject([{ method: 'POST', config: { data: { label: 'web-1' } } }]);
    });

    it('finds the server by its label when the answer got lost', async () => {
      const requests = fakeHttp((method) =>
        method === 'POST'
          ? { status: 504 }
          : {
              data: {
                data: [
                  { id: 1, label: 'other' },
                  { id: 2, label: 'web-1' },
                ],
              },
            },
      );

      await expect(instances.createInstance({ label: 'web-1' })).resolves.toBe('2');
      expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1);
    });

    it('reports the lost answer when there is no such server, and a missing id', async () => {
      fakeHttp((method) => (method === 'POST' ? { status: 504 } : { data: { data: [] } }));
      await expect(instances.createInstance({ label: 'web-1' })).rejects.toMatchObject({ code: 'unavailable' });
      fakeHttp(() => ({}));
      await expect(instances.createInstance({ label: 'web-1' })).rejects.toThrow('returned no server id');
    });
  });

  it('checks ids before they become part of a path', () => {
    expect(instances.instancePath('123')).toBe('/linode/instances/123');
    expect(() => instances.instancePath('1/../../account')).toThrow('Invalid server id');
  });

  it('sends power actions with a body', async () => {
    const requests = fakeHttp(() => ({}));

    await instances.power('1', 'boot');
    expect(requests[0]).toMatchObject({
      method: 'POST',
      url: 'https://api.linode.com/v4/linode/instances/1/boot',
      config: { data: {} },
    });
  });

  it('waits for states', async () => {
    const states = ['booting', 'running', 'shutting_down', 'offline'];

    fakeHttp(() => ({ data: { id: 1, status: states.shift() } }));
    await expect(instances.waitForSettled('1', 1000)).resolves.toMatchObject({ status: 'running' });
    await instances.waitForStatus('1', 'offline');
    expect(states).toEqual([]);
    fakeHttp(() => ({ data: { id: 1, status: 'busy' } }));
    await expect(instances.waitForSettled('1', 5)).rejects.toMatchObject({ code: 'timeout' });
  });

  it('waits until the new type is there and the server has settled', async () => {
    const answers = [
      { type: 'small', status: 'offline' },
      { type: 'big', status: 'resizing' },
      { type: 'big', status: 'offline' },
    ];
    const requests = fakeHttp(() => ({ data: answers.shift() }));

    await instances.waitForType('1', 'big');
    expect(requests).toHaveLength(3);
  });

  describe('shrinkDiskTo', () => {
    const path = '/linode/instances/1';
    const disks = (...sizes: Array<[number, string]>) => ({
      data: { data: sizes.map(([size, filesystem], id) => ({ id, size, filesystem })) },
    });

    it('leaves disks alone that fit', async () => {
      const requests = fakeHttp(() => disks([900, 'ext4'], [100, 'swap']));

      await instances.shrinkDiskTo(path, 1000);
      expect(requests).toHaveLength(1);
    });

    it('shrinks the largest data disk by what is too much and waits for it', async () => {
      const states = ['not ready', 'ready'];
      const requests = fakeHttp((method, url) => {
        if (url.endsWith('/disks')) return disks([200, 'ext4'], [1000, 'ext4'], [2000, 'swap']);

        return method === 'GET' ? { data: { status: states.shift(), size: 500 } } : {};
      });

      await instances.shrinkDiskTo(path, 2700);
      expect(requests[1]).toMatchObject({
        url: 'https://api.linode.com/v4/linode/instances/1/disks/1/resize',
        config: { data: { size: 500 } },
      });
      expect(requests).toHaveLength(4);
    });

    it('refuses what can never fit', async () => {
      fakeHttp(() => disks([500, 'ext4'], [2000, 'swap']));
      await expect(instances.shrinkDiskTo(path, 1000)).rejects.toThrow('do not fit');
      fakeHttp(() => disks([2000, 'swap']));
      await expect(instances.shrinkDiskTo(path, 1000)).rejects.toThrow('do not fit');
    });
  });
});
