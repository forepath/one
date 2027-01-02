import { KeyPinsOfServersService } from './key-pins-of-servers.service';

describe('KeyPinsOfServersService', () => {
  it('reads, pins and clears the key of the service', async () => {
    const items = {
      findSshHostKeyFingerprint: jest.fn().mockResolvedValue('SHA256:abc'),
      pinSshHostKeyFingerprint: jest.fn(),
      clearSshHostKeyFingerprint: jest.fn(),
    };
    const service = new KeyPinsOfServersService(items as never);

    await expect(service.findFingerprint('item-1')).resolves.toBe('SHA256:abc');
    await service.pin('item-1', 'SHA256:def');
    await service.clear('item-1');

    expect(items.pinSshHostKeyFingerprint).toHaveBeenCalledWith('item-1', 'SHA256:def');
    expect(items.clearSshHostKeyFingerprint).toHaveBeenCalledWith('item-1');
  });
});
