import { NotFoundException } from '@nestjs/common';

import { createHostServices } from '../../testing/host-services.testing';

describe('ContainerAccessService', () => {
  const { containers, subscriptions, serviceRecords, subscriptionAddons, ssh, reset } = createHostServices();

  beforeEach(reset);

  it('rejects when Container Manager addon is not active', async () => {
    subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([]);

    await expect(containers.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects ownership mismatch for customers', async () => {
    await expect(containers.listContainers('sub-1', 'item-1', { userId: 'other' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects canceled subscriptions', async () => {
    subscriptions.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'canceled',
    });

    await expect(containers.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('allows pending withdrawal when the item is still provisioned', async () => {
    subscriptions.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'pending_withdrawal',
    });
    ssh.exec
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ ID: 'abcdef123456', Names: 'web', Image: 'nginx', State: 'running', Status: 'Up 1 minute' })}\n`,
        stderr: '',
      })
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ Name: 'web', CPUPerc: '1.5%', MemPerc: '10%', MemUsage: '10MiB / 100MiB', BlockIO: '1kB / 2kB', NetIO: '3kB / 4kB' })}\n`,
        stderr: '',
      });

    const result = await containers.listContainers('sub-1', 'item-1', { userId: 'user-1' });

    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].name).toBe('web');
  });

  it('rejects non-active provisioning items', async () => {
    serviceRecords.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'pending',
      serverInfoSnapshot: { publicIp: '1.2.3.4' },
    });

    await expect(containers.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
