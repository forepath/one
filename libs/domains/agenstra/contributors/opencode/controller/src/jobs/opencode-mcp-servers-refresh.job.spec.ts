import { opencodeMcpServersRefreshJob, OpencodeMcpServersRefreshRunner } from './opencode-mcp-servers-refresh.job';

describe('opencode-mcp-servers.refresh', () => {
  it('loads the catalog again', async () => {
    const service = { refreshFromOfficialRegistry: jest.fn() };

    await new OpencodeMcpServersRefreshRunner(service as never).run();

    expect(service.refreshFromOfficialRegistry).toHaveBeenCalledTimes(1);
  });

  it('runs only once at a time', () => {
    expect(opencodeMcpServersRefreshJob.name).toBe('opencode-mcp-servers.refresh');
    expect(opencodeMcpServersRefreshJob.lock?.({})).toBe('opencode-mcp-servers-refresh');
  });
});
