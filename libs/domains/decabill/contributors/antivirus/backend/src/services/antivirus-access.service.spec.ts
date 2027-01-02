import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { AntivirusTestServices, statusOutput } from '../testing/antivirus-services.testing';

describe('AntivirusAccessService', () => {
  const { host, item, reset, service, subscriptionAddonsRepository } = new AntivirusTestServices();

  beforeEach(reset);

  it('hides services of other users and services without the add-on', async () => {
    await expect(service.getOverview('sub-1', 'item-1', { userId: 'someone-else' })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);
    await expect(service.getOverview('sub-1', 'item-1', { userId: 'user-1' })).rejects.toThrow(
      'Antivirus is not enabled for this service',
    );
    expect(host.run).not.toHaveBeenCalled();
  });

  it('closes suspended services to customers but not to admins', async () => {
    item.suspendedAt = new Date();
    host.run.mockResolvedValue({ code: 0, stdout: statusOutput(), transport: 'ssh' });

    await expect(service.getOverview('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.getOverview('sub-1', 'item-1', { asAdmin: true })).resolves.toEqual(
      expect.objectContaining({ status: expect.objectContaining({ installed: true }) }),
    );
  });
});
