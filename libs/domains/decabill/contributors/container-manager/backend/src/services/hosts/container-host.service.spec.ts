import { BadRequestException } from '@nestjs/common';

import { createHostServices } from '../../testing/host-services.testing';
import { inBackground } from '../../utils/background-work.utils';

describe('ContainerHostService', () => {
  const { host, containers, serviceRecords, ssh, reset } = createHostServices();

  beforeEach(reset);

  it('jobs ask a server that does not answer once, requests always', async () => {
    const item = { id: 'item-off', sshPrivateKey: 'KEY', serverInfoSnapshot: { publicIp: '1.2.3.4' } } as never;
    const ask = async () => await host.runOnHost(item, 'true');

    ssh.waitUntilReachable.mockRejectedValue(new Error('Timed out waiting for SSH on 1.2.3.4:22 after 60000ms'));
    await expect(inBackground(ask)).rejects.toThrow('Timed out');
    await expect(inBackground(ask)).rejects.toThrow('does not answer');
    expect(ssh.waitUntilReachable).toHaveBeenCalledTimes(1);
    await expect(ask()).rejects.toThrow('Timed out');
    expect(ssh.waitUntilReachable).toHaveBeenCalledTimes(2);
    ssh.waitUntilReachable.mockResolvedValue(undefined);
    ssh.exec.mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });
    host.serverIsBack('item-off');
    await expect(inBackground(ask)).resolves.toMatchObject({ code: 0 });
  });

  it('rejects invalid public IP values', async () => {
    serviceRecords.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: 'evil.example;rm -rf /' },
    });

    await expect(containers.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
