import type { Repository } from 'typeorm';

import type { NodeAgentEntity } from '../entities/node-agent.entity';

import { NodeAgentsRepository } from './node-agents.repository';

describe('NodeAgentsRepository', () => {
  it('counts the agents of all tenants by connection, without those that were never installed', async () => {
    const count = jest.fn(async ({ where }: { where: { connected: boolean } }) => (where.connected ? 3 : 1));
    const agents = new NodeAgentsRepository({ count } as unknown as Repository<NodeAgentEntity>);

    await expect(agents.countByConnection()).resolves.toEqual({ online: 3, offline: 1 });
    expect(count).toHaveBeenCalledWith({ where: { status: 'enrolled', connected: true } });
    expect(count).toHaveBeenCalledWith({ where: { status: 'enrolled', connected: false } });
  });
});
