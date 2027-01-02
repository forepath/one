import { ContainerSwarmManagerCommandsService } from './container-swarm-manager-commands.service';

describe('ContainerSwarmManagerCommandsService', () => {
  const managers = { onManager: jest.fn() };
  const swarm = { id: 's1', clusterId: 'c1' } as never;
  const service = new ContainerSwarmManagerCommandsService(managers as never);

  it('returns what the manager answers', async () => {
    managers.onManager.mockResolvedValueOnce({ code: 0, stdout: 'ok', stderr: '' });

    await expect(service.onManager(swarm, 'docker service ls')).resolves.toMatchObject({ stdout: 'ok' });
  });

  it('shows the customer the reason of Docker', async () => {
    managers.onManager.mockResolvedValueOnce({
      code: 1,
      stdout: '',
      stderr: '\nError response from daemon: no such service\nmore',
    });

    await expect(service.onManager(swarm, 'x')).rejects.toThrow('no such service');
  });

  it('says when no manager answers', async () => {
    managers.onManager.mockResolvedValueOnce(null);

    await expect(service.onManager(swarm, 'x')).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_NOT_RUNNING' },
    });
    managers.onManager.mockClear();
    // A planned swarm has none yet.
    await expect(service.onManager({ id: 's1', clusterId: null } as never, 'x')).rejects.toThrow('No manager');
    expect(managers.onManager).not.toHaveBeenCalled();
  });
});
