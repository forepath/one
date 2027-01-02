import { Logger } from '@nestjs/common';

import { ProvisioningServicesFixture, REFERENCE } from '../testing/provisioning-services.testing';

describe('ProvisionedServersService', () => {
  let parts: ProvisioningServicesFixture;

  beforeEach(() => {
    for (const level of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, level).mockImplementation();

    parts = new ProvisioningServicesFixture();
  });

  afterEach(() => jest.restoreAllMocks());

  describe('getInformation', () => {
    it('asks the cloud and stores what it says', async () => {
      await expect(parts.servers.getInformation('w1')).resolves.toEqual({
        serverId: 's1',
        serverName: 'server',
        publicIp: '192.0.2.4',
        privateIp: '10.0.0.4',
        serverStatus: 'running',
        providerType: 'acme',
      });
      expect(parts.provider.getServerInfo).toHaveBeenCalledWith('s1');
      expect(parts.references.update).toHaveBeenCalledWith('r1', {
        publicIp: '192.0.2.4',
        privateIp: '10.0.0.4',
        serverName: 'server',
      });
    });

    it('shows what is stored when the cloud is no longer there', async () => {
      parts.references.findByClientId.mockResolvedValue({ ...REFERENCE, providerType: 'gone', privateIp: '' });

      await expect(parts.servers.getInformation('w1')).resolves.toEqual({
        serverId: 's1',
        serverName: 'server',
        publicIp: '192.0.2.4',
        privateIp: undefined,
        providerType: 'gone',
      });
      expect(parts.references.update).not.toHaveBeenCalled();
    });

    it('stores nothing when the cloud does not answer', async () => {
      parts.provider.getServerInfo.mockRejectedValue(new Error('timeout'));

      await expect(parts.servers.getInformation('w1')).rejects.toThrow('timeout');
      expect(parts.references.update).not.toHaveBeenCalled();
    });

    it('does not find the server of an ordinary workspace', async () => {
      parts.references.findByClientId.mockResolvedValue(null);

      await expect(parts.servers.getInformation('w1')).rejects.toThrow('No provisioning reference found for client w1');
    });
  });

  describe('removeByWorkspace', () => {
    it('deletes the server, and then the workspace without another check of the access', async () => {
      await parts.servers.removeByWorkspace('w1', 'u1');

      expect(parts.steps).toEqual(['removal announced', 'server deleted', 'workspace deleted']);
      expect(parts.listeners.announceRemoved).toHaveBeenCalledWith(REFERENCE, 'u1');
      expect(parts.provider.deleteServer).toHaveBeenCalledWith('s1', { notify: parts.notify });
      expect(parts.workspaces.remove).toHaveBeenCalledWith('w1', { isApiKeyAuth: true });
      expect(parts.publish).not.toHaveBeenCalled();
    });

    it('also deletes the workspace when the cloud does not answer, and reports the server that is left', async () => {
      parts.provider.deleteServer.mockRejectedValue(new Error('timeout'));

      await parts.servers.removeByWorkspace('w1');

      expect(parts.steps).toEqual(['removal announced', 'workspace deleted']);
      expect(parts.publish.mock.calls).toEqual([
        [
          'client.deprovision_failed',
          { clientId: 'w1', data: { clientId: 'w1', providerType: 'acme', serverId: 's1', reason: 'delete_failed' } },
        ],
      ]);
    });

    it('does the same when the cloud is no longer there', async () => {
      parts.references.findByClientId.mockResolvedValue({ ...REFERENCE, providerType: 'gone' });

      await parts.servers.removeByWorkspace('w1');

      expect(parts.steps).toEqual(['removal announced', 'workspace deleted']);
      expect(parts.publish.mock.calls[0][1]).toMatchObject({ data: { reason: 'provider_unavailable' } });
    });

    it('reports a workspace that could not be deleted', async () => {
      parts.workspaces.remove.mockRejectedValue(new Error('database'));

      await expect(parts.servers.removeByWorkspace('w1')).rejects.toThrow('database');
      expect(parts.steps).toEqual(['removal announced', 'server deleted']);
    });

    it('does nothing for an ordinary workspace', async () => {
      parts.references.findByClientId.mockResolvedValue(null);

      await expect(parts.servers.removeByWorkspace('w1')).rejects.toThrow(
        'No provisioning reference found for client w1',
      );
      expect(parts.steps).toEqual([]);
    });
  });
});
