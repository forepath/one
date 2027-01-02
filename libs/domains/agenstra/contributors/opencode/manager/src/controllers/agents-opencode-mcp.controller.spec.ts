import type { OpenCodeMcpService } from '../services/opencode-mcp.service';

import { AgentsOpencodeMcpController } from './agents-opencode-mcp.controller';

describe('AgentsOpencodeMcpController', () => {
  const mcp = {
    listMcpStatuses: jest.fn().mockResolvedValue({ servers: [] }),
    startMcpAuth: jest.fn().mockResolvedValue({ authorizationUrl: 'https://idp' }),
    completeMcpAuth: jest.fn().mockResolvedValue({ name: 'x', status: 'connected' }),
    removeMcpAuth: jest.fn().mockResolvedValue({ success: true }),
  };
  const controller = new AgentsOpencodeMcpController(mcp as unknown as OpenCodeMcpService);

  it('passes the requests for the servers of the environment on', async () => {
    await expect(controller.listStatuses('a1')).resolves.toEqual({ servers: [] });
    await controller.startAuth('a1', 'x', { redirectUri: 'https://cb' });
    expect(mcp.startMcpAuth).toHaveBeenCalledWith('a1', 'x', 'https://cb');
    await controller.completeAuth('a1', 'x', { code: 'c' });
    expect(mcp.completeMcpAuth).toHaveBeenCalledWith('a1', 'x', 'c');
    await expect(controller.removeAuth('a1', 'x')).resolves.toEqual({ success: true });
  });
});
