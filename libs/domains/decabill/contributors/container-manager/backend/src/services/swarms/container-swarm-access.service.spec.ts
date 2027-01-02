import { ConflictException, NotFoundException } from '@nestjs/common';

import { ContainerSwarmAccessService } from './container-swarm-access.service';

describe('ContainerSwarmAccessService', () => {
  const swarms = { findById: jest.fn(), findByIdAndUserId: jest.fn() };
  const service = new ContainerSwarmAccessService(swarms as never);
  const customer = { userId: 'user-1' };

  beforeEach(() => jest.resetAllMocks());

  it('shows customers their own swarms and administrators all', async () => {
    swarms.findByIdAndUserId.mockResolvedValueOnce({ id: 's1' }).mockResolvedValueOnce(null);
    swarms.findById.mockResolvedValueOnce({ id: 's1' });

    await expect(service.access('s1', customer)).resolves.toEqual({ id: 's1' });
    await expect(service.access('s1', customer)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.access('s1', { asAdmin: true })).resolves.toEqual({ id: 's1' });
    expect(swarms.findByIdAndUserId).toHaveBeenCalledWith('s1', 'user-1');
  });

  it('changes nothing while a swarm is dissolved or recovered', async () => {
    swarms.findByIdAndUserId
      .mockResolvedValueOnce({ state: 'dissolving' })
      .mockResolvedValueOnce({ state: 'recovering' })
      .mockResolvedValueOnce({ state: 'active' });

    await expect(service.changeable('s1', customer)).rejects.toThrow('is being dissolved');
    await expect(service.changeable('s1', customer)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.changeable('s1', customer)).resolves.toEqual({ state: 'active' });
  });

  it('only recovers a swarm that was started and cannot be managed', async () => {
    swarms.findByIdAndUserId
      .mockResolvedValueOnce({ state: 'active', clusterId: 'c' })
      .mockResolvedValueOnce({ state: 'unreachable', clusterId: null })
      .mockResolvedValueOnce({ state: 'unreachable', clusterId: 'c' });

    for (let run = 0; run < 2; run += 1) {
      await expect(service.recoverable('s1', customer)).rejects.toMatchObject({ response: { reason: 'working' } });
    }

    await expect(service.recoverable('s1', customer)).resolves.toMatchObject({ state: 'unreachable' });
  });
});
