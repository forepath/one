import type { Response } from 'express';

import { McpSignInService } from '../services/mcp-sign-in.service';
import { McpOAuthFlowError } from '../types/mcp-oauth.types';
import { signMcpOAuthCallback } from '../utils/mcp-oauth-callback.utils';

import { McpOAuthCallbackController } from './mcp-oauth-callback.controller';

describe('McpOAuthCallbackController', () => {
  const clientId = '11111111-1111-4111-8111-111111111111';
  const agentId = '22222222-2222-4222-8222-222222222222';
  const secret = 'callback-secret-for-spec';
  let agentProxy: { completeMcpAuth: jest.Mock };
  let pendingFlows: { consume: jest.Mock };
  let notices: { publishAgentConfigUpdated: jest.Mock };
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
    notices = { publishAgentConfigUpdated: jest.fn() };
    controller = new McpOAuthCallbackController(
      new McpSignInService(agentProxy as never, {} as never, pendingFlows as never, notices as never),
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

  it('announces the server, never the code', async () => {
    await call({ code: 'secret-code', state: 'st', ...signed() });

    expect(notices.publishAgentConfigUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ clientId, agentId, secretKeysChanged: ['mcp:linear'], updatedByUserId: null }),
    );
    expect(JSON.stringify(notices.publishAgentConfigUpdated.mock.calls)).not.toContain('secret-code');
  });

  it.each([
    ['a missing signature', { exp: '1' }, 400, 'Missing authorization code or callback signature'],
    ['a broken expiry', { exp: 'soon', sig: 'x' }, 400, 'Invalid callback expiry'],
  ])('refuses %s', async (_label, query, status, message) => {
    await expect(call({ code: 'c', state: 'st', ...query })).resolves.toMatchObject({
      status,
      html: expect.stringContaining(message),
    });
  });

  it('hides a missing secret', async () => {
    const query = { code: 'c', state: 'st', ...signed() };

    delete process.env['MCP_OAUTH_CALLBACK_SECRET'];

    try {
      await expect(call(query)).resolves.toMatchObject({
        status: 500,
        html: expect.stringContaining('MCP OAuth callback is not configured'),
      });
    } finally {
      process.env['MCP_OAUTH_CALLBACK_SECRET'] = secret;
    }
  });

  it('shows why OpenCode did not take the code', async () => {
    agentProxy.completeMcpAuth.mockRejectedValue(new Error('invalid_grant'));

    await expect(call({ code: 'c', state: 'st', ...signed() })).resolves.toMatchObject({
      status: 400,
      html: expect.stringContaining('invalid_grant'),
    });
    expect(notices.publishAgentConfigUpdated).not.toHaveBeenCalled();
  });
});
