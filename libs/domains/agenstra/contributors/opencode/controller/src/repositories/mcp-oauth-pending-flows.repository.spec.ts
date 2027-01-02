import { LessThan } from 'typeorm';

import { McpOAuthPendingFlowsRepository } from './mcp-oauth-pending-flows.repository';

describe('McpOAuthPendingFlowsRepository', () => {
  const target = { clientId: 'client', agentId: 'agent', serverName: 'linear' };
  const now = new Date('2026-12-03T10:00:00.000Z');
  const query: Record<string, jest.Mock> = {
    delete: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    returning: jest.fn().mockReturnThis(),
    execute: jest.fn(async () => ({ raw: [{ issuer_origin: 'https://auth.example.com', expires_at: now }] })),
  };
  const table = { delete: jest.fn(), upsert: jest.fn(), createQueryBuilder: () => query };
  const repository = new McpOAuthPendingFlowsRepository(table as never);

  it('deletes what has expired', async () => {
    await repository.deleteExpired(now);

    expect(table.delete).toHaveBeenCalledWith({ expiresAt: LessThan(now) });
  });

  it('keeps one flow per server', async () => {
    const flow = { stateHash: 'hash', issuerOrigin: 'https://auth.example.com', expiresAt: now };

    await repository.store(target, flow);

    expect(table.upsert).toHaveBeenCalledWith(
      { ...target, ...flow },
      { conflictPaths: ['clientId', 'agentId', 'serverName'] },
    );
  });

  it('takes the flow with this state only', async () => {
    await expect(repository.take(target, 'hash')).resolves.toEqual({
      issuerOrigin: 'https://auth.example.com',
      expiresAt: now,
    });
    expect(query['where']).toHaveBeenCalledWith(expect.stringContaining('state_hash = :stateHash'), {
      ...target,
      stateHash: 'hash',
    });
    expect(query['returning']).toHaveBeenCalledWith(['issuerOrigin', 'expiresAt']);
  });
});
