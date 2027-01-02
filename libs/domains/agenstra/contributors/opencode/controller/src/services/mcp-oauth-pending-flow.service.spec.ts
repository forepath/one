import { McpOAuthPendingFlowsRepository } from '../repositories/mcp-oauth-pending-flows.repository';
import { McpOAuthFlowError } from '../types/mcp-oauth.types';
import { hashMcpOAuthState } from '../utils/mcp-oauth-callback.utils';

import { McpOAuthPendingFlowService } from './mcp-oauth-pending-flow.service';

describe('McpOAuthPendingFlowService', () => {
  const target = {
    clientId: '11111111-1111-4111-8111-111111111111',
    agentId: '22222222-2222-4222-8222-222222222222',
    serverName: 'linear',
  };
  const now = new Date('2026-12-03T10:00:00.000Z');
  let raw: Array<{ issuer_origin: string; expires_at: Date | string }>;
  let queryBuilder: Record<string, jest.Mock>;
  let repository: { delete: jest.Mock; upsert: jest.Mock; createQueryBuilder: jest.Mock };
  let service: McpOAuthPendingFlowService;

  beforeEach(() => {
    raw = [{ issuer_origin: 'https://auth.example.com', expires_at: new Date(now.getTime() + 60_000) }];
    queryBuilder = {
      delete: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn().mockReturnThis(),
      execute: jest.fn().mockImplementation(async () => ({ raw, affected: raw.length })),
    };
    repository = {
      delete: jest.fn().mockResolvedValue({ affected: 0 }),
      upsert: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(() => queryBuilder),
    };
    service = new McpOAuthPendingFlowService(new McpOAuthPendingFlowsRepository(repository as never));
  });

  describe('record', () => {
    it('stores the hashed state and issuer origin for 10 minutes, replacing earlier flows', async () => {
      await service.record(
        target,
        { authorizationUrl: 'https://auth.example.com/authorize?state=abc', oauthState: 'abc' },
        now,
      );

      expect(repository.delete).toHaveBeenCalledTimes(1);
      expect(repository.upsert).toHaveBeenCalledWith(
        {
          ...target,
          stateHash: hashMcpOAuthState('abc'),
          issuerOrigin: 'https://auth.example.com',
          expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        },
        { conflictPaths: ['clientId', 'agentId', 'serverName'] },
      );
    });

    it('never stores the plain state', async () => {
      await service.record(target, { authorizationUrl: 'https://auth.example.com/authorize?state=plain-secret' }, now);

      expect(JSON.stringify(repository.upsert.mock.calls)).not.toContain('plain-secret');
    });

    it('fails closed without a state and stores nothing', async () => {
      await expect(
        service.record(target, { authorizationUrl: 'https://auth.example.com/authorize' }, now),
      ).rejects.toBeInstanceOf(McpOAuthFlowError);
      expect(repository.upsert).not.toHaveBeenCalled();
    });
  });

  describe('consume', () => {
    it('deletes the matching flow by target and state hash', async () => {
      await service.consume(target, { state: 'abc' }, now);

      expect(queryBuilder.where).toHaveBeenCalledWith(expect.stringContaining('state_hash = :stateHash'), {
        ...target,
        stateHash: hashMcpOAuthState('abc'),
      });
      expect(queryBuilder.returning).toHaveBeenCalledWith(['issuerOrigin', 'expiresAt']);
    });

    it('reads the row from the Postgres driver shape [rows, affectedCount]', async () => {
      queryBuilder.execute.mockResolvedValueOnce({ raw: [raw, 1], affected: 1 });

      await expect(
        service.consume(target, { state: 'abc', iss: 'https://auth.example.com' }, now),
      ).resolves.toBeUndefined();
    });

    it('applies the expiry and issuer checks to the Postgres driver shape', async () => {
      queryBuilder.execute.mockResolvedValueOnce({ raw: [raw, 1], affected: 1 });
      await expect(service.consume(target, { state: 'abc', iss: 'https://evil.example.com' }, now)).rejects.toThrow(
        /unexpected issuer/,
      );

      queryBuilder.execute.mockResolvedValueOnce({
        raw: [[{ issuer_origin: 'https://auth.example.com', expires_at: '2026-12-03T09:59:59.000Z' }], 1],
        affected: 1,
      });
      await expect(service.consume(target, { state: 'abc' }, now)).rejects.toThrow(/expired/);
    });

    it('treats an unparsable expiry as expired', async () => {
      raw = [{ issuer_origin: 'https://auth.example.com', expires_at: 'not-a-date' }];

      await expect(service.consume(target, { state: 'abc' }, now)).rejects.toThrow(/expired/);
    });

    it.each([[[[], 0]], [undefined], [[null]], [[{ expires_at: new Date() }]]])(
      'treats an empty or malformed result %p as unknown',
      async (rawResult) => {
        queryBuilder.execute.mockResolvedValueOnce({ raw: rawResult, affected: 0 });

        await expect(service.consume(target, { state: 'abc' }, now)).rejects.toThrow(/Unknown or already used/);
      },
    );

    it('accepts a matching RFC 9207 issuer', async () => {
      await expect(
        service.consume(target, { state: 'abc', iss: 'https://auth.example.com/tenant' }, now),
      ).resolves.toBeUndefined();
    });

    it('requires a state', async () => {
      await expect(service.consume(target, {}, now)).rejects.toThrow('Missing OAuth state');
      await expect(service.consume(target, { state: '  ' }, now)).rejects.toThrow('Missing OAuth state');
      expect(queryBuilder.execute).not.toHaveBeenCalled();
    });

    it('rejects unknown, wrong or reused states', async () => {
      raw = [];

      await expect(service.consume(target, { state: 'wrong' }, now)).rejects.toThrow(/Unknown or already used/);
    });

    it('rejects expired flows', async () => {
      raw = [{ issuer_origin: 'https://auth.example.com', expires_at: '2026-12-03T09:59:59.000Z' }];

      await expect(service.consume(target, { state: 'abc' }, now)).rejects.toThrow(/expired/);
    });

    it.each(['https://evil.example.com', '', 'https://auth.example.com?x=1'])(
      'rejects a mismatching issuer %p',
      async (iss) => {
        await expect(service.consume(target, { state: 'abc', iss }, now)).rejects.toThrow(/unexpected issuer/);
      },
    );
  });
});
