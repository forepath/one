import { BadRequestException } from '@nestjs/common';

import { ServersOfWorkspacesService } from './servers-of-workspaces.service';

describe('ServersOfWorkspacesService', () => {
  const references = { findByClientId: jest.fn() };
  const provisioning = { deleteProvisionedServer: jest.fn() };
  const servers = new ServersOfWorkspacesService(references as never, provisioning as never);

  it('knows which workspaces run on servers of the application', async () => {
    references.findByClientId.mockResolvedValueOnce({ id: 'r1' }).mockResolvedValueOnce(null);

    await expect(servers.describeWorkspace('w1')).resolves.toEqual({ isAutoProvisioned: true });
    await expect(servers.describeWorkspace('w2')).resolves.toEqual({ isAutoProvisioned: false });
  });

  it('removes the server together with the workspace', async () => {
    provisioning.deleteProvisionedServer.mockResolvedValue(undefined);

    await expect(servers.removeWorkspace('w1')).resolves.toBe(true);
    expect(provisioning.deleteProvisionedServer).toHaveBeenCalledWith('w1');
  });

  it('is not responsible for a workspace without a server', async () => {
    provisioning.deleteProvisionedServer.mockRejectedValue(
      new BadRequestException('No provisioning reference found for client w1'),
    );

    await expect(servers.removeWorkspace('w1')).resolves.toBe(false);
  });

  it.each([new BadRequestException('Something else'), new Error('No provisioning reference')])(
    'stops the removal after %s',
    async (error) => {
      provisioning.deleteProvisionedServer.mockRejectedValue(error);

      await expect(servers.removeWorkspace('w1')).rejects.toBe(error);
    },
  );
});
