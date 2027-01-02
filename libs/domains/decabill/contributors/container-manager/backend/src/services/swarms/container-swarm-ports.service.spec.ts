import { ContainerSwarmPortsService } from './container-swarm-ports.service';

describe('ContainerSwarmPortsService', () => {
  const swarm = { id: 's1', name: 'shop', networkId: 'n1' } as never;
  const networks = {
    listMembers: jest.fn().mockResolvedValue([
      { memberId: 'm1', itemId: 'a' },
      { memberId: 'm2', itemId: 'b' },
    ]),
    saveUse: jest.fn(),
  };
  const service = new ContainerSwarmPortsService(networks as never);

  it('opens the ports of Docker between the members', async () => {
    await service.openPorts(swarm, [{ member: { memberId: 'm1' } }, { member: { memberId: 'm2' } }] as never);

    expect(networks.saveUse).toHaveBeenCalledWith({
      networkId: 'n1',
      ref: 's1',
      label: 'Swarm shop',
      ports: expect.arrayContaining([
        expect.objectContaining({ portFrom: 2377 }),
        expect.objectContaining({ portFrom: 4789 }),
      ]),
      memberIds: ['m1', 'm2'],
    });
  });

  it('keeps them only for servers that are in the swarm', async () => {
    await service.closePorts(swarm, [
      { itemId: 'a', dockerNodeId: 'd1' },
      { itemId: 'b', dockerNodeId: null },
      { itemId: 'c', dockerNodeId: 'd3' },
    ] as never);

    expect(networks.saveUse).toHaveBeenLastCalledWith(expect.objectContaining({ memberIds: ['m1'] }));
  });
});
