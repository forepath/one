import { BadRequestException } from '@nestjs/common';

import { createHostServices } from '../../testing/host-services.testing';

describe('ContainerFailuresService', () => {
  const { containers, plans, ssh, publisher, reset } = createHostServices();

  beforeEach(reset);

  it('maps collection failures to BadRequest and publishes notification', async () => {
    ssh.exec.mockRejectedValue(new Error('boom'));
    plans.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', name: 'Plan' });

    await expect(containers.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.collection_failed',
      expect.objectContaining({ subscriptionId: 'sub-1', itemId: 'item-1' }),
      'user-1',
    );
  });
});
