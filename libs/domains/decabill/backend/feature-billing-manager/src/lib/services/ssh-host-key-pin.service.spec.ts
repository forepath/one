import { NotFoundException } from '@nestjs/common';

import { SshHostKeyPinService } from './ssh-host-key-pin.service';

describe('SshHostKeyPinService', () => {
  const sshExecutor = { setHostKeyStore: jest.fn() };
  const itemsRepository = {
    findSshHostKeyFingerprint: jest.fn(),
    pinSshHostKeyFingerprint: jest.fn(),
    clearSshHostKeyFingerprint: jest.fn(),
    findByIdAndSubscriptionId: jest.fn(),
  };
  const auditLog = { log: jest.fn() };
  const service = new SshHostKeyPinService(sshExecutor as never, itemsRepository as never, auditLog as never);

  beforeEach(() => jest.clearAllMocks());

  it('registers itself as the host key store of the SSH executor', () => {
    service.onModuleInit();

    expect(sshExecutor.setHostKeyStore).toHaveBeenCalledWith(service);
  });

  it('reads and pins fingerprints per subscription item', async () => {
    itemsRepository.findSshHostKeyFingerprint.mockResolvedValue('SHA256:abc');

    await expect(service.getPinnedFingerprint('item-1')).resolves.toBe('SHA256:abc');
    await service.pinFingerprint('item-1', 'SHA256:def');

    expect(itemsRepository.pinSshHostKeyFingerprint).toHaveBeenCalledWith('item-1', 'SHA256:def');
  });

  it('resets the pinned key of an item of the subscription and audits it', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue({ id: 'item-1', subscription: { userId: 'user-1' } });

    await service.resetForItem('sub-1', 'item-1', 'admin-1');

    expect(itemsRepository.clearSshHostKeyFingerprint).toHaveBeenCalledWith('item-1');
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'subscription.service.ssh_host_key_reset', userId: 'user-1' }),
    );
  });

  it('rejects items of another subscription', async () => {
    itemsRepository.findByIdAndSubscriptionId.mockResolvedValue(null);

    await expect(service.resetForItem('sub-1', 'item-9', 'admin-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(itemsRepository.clearSshHostKeyFingerprint).not.toHaveBeenCalled();
  });
});
