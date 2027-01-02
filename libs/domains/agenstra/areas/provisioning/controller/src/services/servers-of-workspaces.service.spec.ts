import { ServersOfWorkspacesService } from './servers-of-workspaces.service';

describe('ServersOfWorkspacesService', () => {
  const server = { id: 'r1', clientId: 'w1', providerType: 'acme', serverId: 's1' };
  const servers = {
    findByWorkspace: jest.fn(async (id: string) => (id === 'w1' ? server : null)),
    remove: jest.fn(async () => undefined),
  };
  const service = new ServersOfWorkspacesService(servers as never);

  beforeEach(() => jest.clearAllMocks());

  it('knows which workspaces run on servers of the application', async () => {
    await expect(service.describeWorkspace('w1')).resolves.toEqual({ isAutoProvisioned: true });
    await expect(service.describeWorkspace('w2')).resolves.toEqual({ isAutoProvisioned: false });
  });

  it('removes the server together with the workspace', async () => {
    await expect(service.removeWorkspace('w1')).resolves.toBe(true);
    expect(servers.remove).toHaveBeenCalledWith(server);
  });

  it('is not responsible for a workspace without a server', async () => {
    await expect(service.removeWorkspace('w2')).resolves.toBe(false);
    expect(servers.remove).not.toHaveBeenCalled();
  });

  it('stops the removal after an error', async () => {
    const error = new Error('database');

    servers.remove.mockRejectedValueOnce(error);

    await expect(service.removeWorkspace('w1')).rejects.toBe(error);
  });
});
