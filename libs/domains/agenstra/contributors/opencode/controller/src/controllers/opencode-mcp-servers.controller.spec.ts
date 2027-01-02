import { OpencodeMcpServersController } from './opencode-mcp-servers.controller';

describe('OpencodeMcpServersController', () => {
  const catalog = { listServers: jest.fn(async () => ({})), getServerOrThrow: jest.fn(async () => ({})) };
  const controller = new OpencodeMcpServersController(catalog as never);

  it('keeps the size of a page within its limits', async () => {
    await controller.list();
    await controller.list('ai', 5000, -3);

    expect(catalog.listServers.mock.calls).toEqual([
      [{ search: undefined, limit: 20, offset: 0 }],
      [{ search: 'ai', limit: 100, offset: 0 }],
    ]);
  });

  it('reads one entry', async () => {
    await controller.getOne('io.example/fs');

    expect(catalog.getServerOrThrow).toHaveBeenCalledWith('io.example/fs');
  });
});
