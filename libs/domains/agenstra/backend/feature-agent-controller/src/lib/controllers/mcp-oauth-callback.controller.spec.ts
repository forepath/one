import type { Response } from 'express';

import type { ClientAgentOpencodeConfigProxyService } from '../services/client-agent-opencode-config-proxy.service';
import type { McpOAuthPendingFlowService } from '../services/mcp-oauth-pending-flow.service';
import { McpOAuthFlowError, signMcpOAuthCallback } from '../utils/mcp-oauth-callback.util';

import { McpOAuthCallbackController } from './mcp-oauth-callback.controller';

describe('McpOAuthCallbackController', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const agentId = '22222222-2222-4222-8222-222222222222';
  const secret = 'callback-secret-for-spec';
  let agentProxy: { completeMcpAuth: jest.Mock };
  let pendingFlows: { consume: jest.Mock };
  let controller: McpOAuthCallbackController;
  let res: { status: jest.Mock; type: jest.Mock; send: jest.Mock };
  const originalSecret = process.env['MCP_OAUTH_CALLBACK_SECRET'];

  beforeAll(() => {
    process.env['MCP_OAUTH_CALLBACK_SECRET'] = secret;
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env['MCP_OAUTH_CALLBACK_SECRET'];
    } else {
      process.env['MCP_OAUTH_CALLBACK_SECRET'] = originalSecret;
    }
  });

  beforeEach(() => {
    agentProxy = { completeMcpAuth: jest.fn().mockResolvedValue({ name: 'linear', status: 'connected' }) };
    pendingFlows = { consume: jest.fn().mockResolvedValue(undefined) };
    controller = new McpOAuthCallbackController(
      agentProxy as unknown as ClientAgentOpencodeConfigProxyService,
      pendingFlows as unknown as McpOAuthPendingFlowService,
    );
    res = { status: jest.fn(), type: jest.fn(), send: jest.fn() };
    res.status.mockReturnValue(res);
    res.type.mockReturnValue(res);
  });

  function signed() {
    const { exp, sig } = signMcpOAuthCallback({ clientId, agentId, name: 'linear' }, secret);

    return { exp: String(exp), sig };
  }

  async function call(query: Record<string, unknown>) {
    await controller.callback(
      clientId,
      agentId,
      'linear',
      query['code'],
      query['state'],
      query['iss'],
      query['error'],
      query['error_description'],
      query['exp'],
      query['sig'],
      res as unknown as Response,
    );

    return { status: res.status.mock.calls[0]?.[0] as number, html: String(res.send.mock.calls[0]?.[0] ?? '') };
  }

  it('consumes the pending flow (state + iss) before handing the code to OpenCode', async () => {
    const result = await call({ code: ' the-code ', state: 'st', iss: 'https://auth.example.com', ...signed() });

    expect(result.status).toBe(200);
    expect(pendingFlows.consume).toHaveBeenCalledWith(
      { clientId, agentId, serverName: 'linear' },
      { state: 'st', iss: 'https://auth.example.com' },
    );
    expect(agentProxy.completeMcpAuth).toHaveBeenCalledWith(clientId, agentId, 'linear', 'the-code');
    expect(pendingFlows.consume.mock.invocationCallOrder[0]).toBeLessThan(
      agentProxy.completeMcpAuth.mock.invocationCallOrder[0],
    );
  });

  it('does not reach OpenCode when the flow check fails', async () => {
    pendingFlows.consume.mockRejectedValue(
      new McpOAuthFlowError('The authorization response came from an unexpected issuer.'),
    );

    const result = await call({ code: 'c', state: 'st', iss: 'https://evil.example.com', ...signed() });

    expect(result.status).toBe(400);
    expect(result.html).toContain('unexpected issuer');
    expect(agentProxy.completeMcpAuth).not.toHaveBeenCalled();
  });

  it('hides internal errors of the flow check', async () => {
    pendingFlows.consume.mockRejectedValue(new Error('connection terminated: db-host:5432'));

    const result = await call({ code: 'c', state: 'st', ...signed() });

    expect(result.status).toBe(400);
    expect(result.html).not.toContain('db-host');
    expect(agentProxy.completeMcpAuth).not.toHaveBeenCalled();
  });

  it('checks the callback signature before touching the pending flow', async () => {
    const result = await call({ code: 'c', state: 'st', exp: signed().exp, sig: 'deadbeef' });

    expect(result.status).toBe(403);
    expect(pendingFlows.consume).not.toHaveBeenCalled();
    expect(agentProxy.completeMcpAuth).not.toHaveBeenCalled();
  });

  it.each([
    ['repeated state', { state: ['a', 'b'] }],
    ['repeated iss', { state: 'st', iss: ['https://auth.example.com', 'https://evil.example.com'] }],
    ['object code', { state: 'st', code: { x: '1' } }],
  ])('rejects %s', async (_label, overrides) => {
    const result = await call({ code: 'c', ...signed(), ...overrides });

    expect(result.status).toBe(400);
    expect(result.html).toContain('Invalid callback parameters');
    expect(pendingFlows.consume).not.toHaveBeenCalled();
    expect(agentProxy.completeMcpAuth).not.toHaveBeenCalled();
  });

  it('escapes IdP error descriptions', async () => {
    const result = await call({ error: 'access_denied', error_description: '<script>x</script>' });

    expect(result.status).toBe(400);
    expect(result.html).not.toContain('<script>');
    expect(pendingFlows.consume).not.toHaveBeenCalled();
  });
});
