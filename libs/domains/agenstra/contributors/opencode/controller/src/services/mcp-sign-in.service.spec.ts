import { BadRequestException } from '@nestjs/common';

import { McpOAuthFlowError } from '../types/mcp-oauth.types';

import { McpSignInService } from './mcp-sign-in.service';

describe('McpSignInService', () => {
  const env = { ...process.env };
  const target = { clientId: 'c', agentId: 'a', serverName: 'linear' };
  const request = { protocol: 'https', headers: { host: 'controller.example:3100' } };
  const manager = { startMcpAuth: jest.fn(async () => ({ authorizationUrl: 'https://auth.example/authorize' })) };
  const flows = { record: jest.fn(async () => undefined) };
  const service = new McpSignInService(
    manager as never,
    { getSummaryForAgent: jest.fn(async () => null) } as never,
    flows as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, MCP_OAUTH_CALLBACK_SECRET: 'secret' };
    delete process.env['MCP_OAUTH_PUBLIC_BASE_URL'];
  });

  afterAll(() => {
    process.env = env;
  });

  it('sends the browser back to a signed address of this controller', async () => {
    await service.start(target, request);

    expect(manager.startMcpAuth).toHaveBeenCalledWith(
      'c',
      'a',
      'linear',
      expect.stringMatching(
        /^https:\/\/controller\.example:3100\/clients\/c\/agents\/a\/opencode\/mcp\/linear\/oauth\/callback\?exp=\d+&sig=[0-9a-f]{64}$/,
      ),
    );
    expect(flows.record).toHaveBeenCalledWith(target, { authorizationUrl: 'https://auth.example/authorize' });
  });

  it('prefers the configured address', async () => {
    process.env['MCP_OAUTH_PUBLIC_BASE_URL'] = 'http://public.example:3100';
    await service.start(target, request);

    expect(manager.startMcpAuth).toHaveBeenCalledWith('c', 'a', 'linear', expect.stringContaining('http://public'));
  });

  it('does not start without a secret', async () => {
    delete process.env['MCP_OAUTH_CALLBACK_SECRET'];

    await expect(service.start(target, request)).rejects.toThrow(
      new BadRequestException('MCP_OAUTH_CALLBACK_SECRET is not configured'),
    );
    expect(manager.startMcpAuth).not.toHaveBeenCalled();
  });

  it('explains an answer of OpenCode that cannot be used, and passes other errors on', async () => {
    flows.record.mockRejectedValueOnce(new McpOAuthFlowError('OpenCode returned an oversized OAuth state'));
    await expect(service.start(target, request)).rejects.toThrow(BadRequestException);

    flows.record.mockRejectedValueOnce(new Error('database is gone'));
    await expect(service.start(target, request)).rejects.toThrow('database is gone');
  });
});
