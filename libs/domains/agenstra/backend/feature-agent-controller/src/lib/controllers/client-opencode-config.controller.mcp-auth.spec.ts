import { BadRequestException, ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { OpencodeMcpAuthCallbackDto } from '../dto/opencode-config.dto';
import { McpOAuthFlowError } from '../utils/mcp-oauth-callback.util';

import { ClientOpencodeConfigController } from './client-opencode-config.controller';

jest.mock('@forepath/identity/backend', () => ({
  ...jest.requireActual('@forepath/identity/backend'),
  ensureWorkspaceManagementAccess: jest.fn().mockResolvedValue(undefined),
}));

describe('ClientOpencodeConfigController MCP authorization', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const agentId = '22222222-2222-4222-8222-222222222222';
  const req = { headers: { host: 'controller.example.com:3100' }, protocol: 'https' } as never;
  let agentProxy: { startMcpAuth: jest.Mock; completeMcpAuth: jest.Mock };
  let configSyncTargets: { getSummaryForAgent: jest.Mock };
  let pendingFlows: { record: jest.Mock; consume: jest.Mock };
  let controller: ClientOpencodeConfigController;

  beforeEach(() => {
    process.env['MCP_OAUTH_CALLBACK_SECRET'] = 'test-secret';
    agentProxy = {
      startMcpAuth: jest.fn().mockResolvedValue({
        authorizationUrl: 'https://auth.example.com/authorize?state=s1',
        oauthState: 's1',
      }),
      completeMcpAuth: jest.fn().mockResolvedValue({ name: 'linear', status: 'connected' }),
    };
    configSyncTargets = { getSummaryForAgent: jest.fn().mockResolvedValue({ syncStatus: 'synced' }) };
    pendingFlows = { record: jest.fn().mockResolvedValue(undefined), consume: jest.fn().mockResolvedValue(undefined) };
    controller = new ClientOpencodeConfigController(
      {} as never,
      agentProxy as never,
      configSyncTargets as never,
      {} as never,
      {} as never,
      pendingFlows as never,
    );
  });

  afterEach(() => {
    delete process.env['MCP_OAUTH_CALLBACK_SECRET'];
  });

  describe('start', () => {
    it('starts the flow when the environment configuration is applied', async () => {
      await expect(controller.startAgentMcpAuth(clientId, agentId, 'linear', req)).resolves.toMatchObject({
        oauthState: 's1',
      });
      expect(pendingFlows.record).toHaveBeenCalled();
    });

    it.each([null, { syncStatus: 'failed' }])('does not block when the sync summary is %p', async (summary) => {
      configSyncTargets.getSummaryForAgent.mockResolvedValue(summary);

      await expect(controller.startAgentMcpAuth(clientId, agentId, 'linear', req)).resolves.toBeDefined();
    });

    it('refuses with 409 while a configuration change is still being applied', async () => {
      configSyncTargets.getSummaryForAgent.mockResolvedValue({ syncStatus: 'pending' });

      await expect(controller.startAgentMcpAuth(clientId, agentId, 'linear', req)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(agentProxy.startMcpAuth).not.toHaveBeenCalled();
      expect(pendingFlows.record).not.toHaveBeenCalled();
    });
  });

  describe('complete with a pasted authorization response', () => {
    const dto = { code: ' code-1 ', state: 'state-1', iss: 'https://auth.example.com' };

    it('consumes the pending flow (state + iss) before handing the code to OpenCode', async () => {
      await expect(controller.completeAgentMcpAuth(clientId, agentId, 'linear', dto)).resolves.toEqual({
        name: 'linear',
        status: 'connected',
      });
      expect(pendingFlows.consume).toHaveBeenCalledWith(
        { clientId, agentId, serverName: 'linear' },
        { state: 'state-1', iss: 'https://auth.example.com' },
      );
      expect(pendingFlows.consume.mock.invocationCallOrder[0]).toBeLessThan(
        agentProxy.completeMcpAuth.mock.invocationCallOrder[0],
      );
      expect(agentProxy.completeMcpAuth).toHaveBeenCalledWith(clientId, agentId, 'linear', 'code-1');
    });

    it('does not pass an absent iss (authorization servers without RFC 9207)', async () => {
      await controller.completeAgentMcpAuth(clientId, agentId, 'linear', { code: 'c', state: 's' });

      expect(pendingFlows.consume).toHaveBeenCalledWith(expect.anything(), { state: 's' });
    });

    it('rejects a response that does not belong to the started flow without reaching OpenCode', async () => {
      pendingFlows.consume.mockRejectedValue(new McpOAuthFlowError('Unknown or already used MCP authorization.'));

      await expect(controller.completeAgentMcpAuth(clientId, agentId, 'linear', dto)).rejects.toThrow(
        new BadRequestException('Unknown or already used MCP authorization.'),
      );
      expect(agentProxy.completeMcpAuth).not.toHaveBeenCalled();
    });

    it('refuses with 409 while a configuration change is pending and keeps the flow', async () => {
      configSyncTargets.getSummaryForAgent.mockResolvedValue({ syncStatus: 'pending' });

      await expect(controller.completeAgentMcpAuth(clientId, agentId, 'linear', dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(pendingFlows.consume).not.toHaveBeenCalled();
      expect(agentProxy.completeMcpAuth).not.toHaveBeenCalled();
    });
  });

  describe('OpencodeMcpAuthCallbackDto', () => {
    const errorsFor = async (body: Record<string, unknown>) =>
      (await validate(plainToInstance(OpencodeMcpAuthCallbackDto, body))).map((error) => error.property);

    it('requires code and state, iss is optional', async () => {
      await expect(errorsFor({ code: 'c', state: 's' })).resolves.toEqual([]);
      await expect(errorsFor({ code: 'c', state: 's', iss: 'https://auth.example.com' })).resolves.toEqual([]);
      await expect(errorsFor({ code: 'c' })).resolves.toEqual(['state']);
      await expect(errorsFor({ state: 's' })).resolves.toEqual(['code']);
    });

    it('rejects non-string and oversized values', async () => {
      await expect(errorsFor({ code: 'c', state: ['a', 'b'] })).resolves.toEqual(['state']);
      await expect(errorsFor({ code: 'c', state: 's', iss: 1 })).resolves.toEqual(['iss']);
      await expect(errorsFor({ code: 'c', state: 'x'.repeat(2049) })).resolves.toEqual(['state']);
      await expect(errorsFor({ code: 'x'.repeat(4097), state: 's' })).resolves.toEqual(['code']);
    });
  });

  describe('webhooks', () => {
    it('publishes agent_config.updated with the MCP server name only after completing the authorization', async () => {
      const publisher = { publishAgentConfigUpdated: jest.fn() };
      const publishing = new ClientOpencodeConfigController(
        {} as never,
        agentProxy as never,
        configSyncTargets as never,
        {} as never,
        {} as never,
        pendingFlows as never,
        publisher as never,
      );

      await publishing.completeAgentMcpAuth(clientId, agentId, 'linear', { code: 'secret-code', state: 's' });

      expect(publisher.publishAgentConfigUpdated).toHaveBeenCalledWith(
        expect.objectContaining({
          layer: 'environment',
          clientId,
          agentId,
          changedRoots: [],
          secretKeysChanged: ['mcp:linear'],
        }),
      );
      expect(JSON.stringify(publisher.publishAgentConfigUpdated.mock.calls)).not.toContain('secret-code');
    });
  });
});
