import { BadRequestException } from '@nestjs/common';

import { createHostServices } from '../../testing/host-services.testing';

describe('ContainerActionsService', () => {
  const { actions, ssh, publisher, auditLog, docker, reset } = createHostServices();

  beforeEach(reset);

  it('starts the Docker setup in the background and audits it once', async () => {
    docker.startEnsureDocker.mockReturnValue(true);

    await expect(actions.installDocker('sub-1', 'item-1', { userId: 'user-1' })).resolves.toEqual({ started: true });
    expect(docker.startEnsureDocker).toHaveBeenCalledWith(
      { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' },
      expect.any(Function),
    );
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'container_manager.docker.install' }));
  });

  it('runs container actions, audits them and publishes addon.action_performed', async () => {
    ssh.exec.mockResolvedValue({ code: 0, stdout: '', stderr: '' });

    const result = await actions.runContainerAction('sub-1', 'item-1', 'abcdef123456', 'restart', {
      userId: 'user-1',
    });

    expect(ssh.exec).toHaveBeenCalledWith(
      expect.any(String),
      22,
      'root',
      expect.any(String),
      expect.stringMatching(/io\.decabill\.owner[\s\S]*\ndocker restart abcdef123456$/),
      expect.any(Object),
    );
    expect(result).toEqual(expect.objectContaining({ action: 'restart', resourceType: 'container' }));
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'container_manager.container.restart', userId: 'user-1' }),
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ moduleKey: 'container-manager', action: 'restart', resourceId: 'abcdef123456' }),
      'user-1',
    );
  });

  it('refuses actions on resources another add-on owns (host-side label check) and publishes nothing', async () => {
    ssh.exec.mockResolvedValue({ code: 42, stdout: '', stderr: 'owned:application-store\n' });

    await expect(
      actions.runContainerAction('sub-1', 'item-1', 'abcdef123456', 'stop', { userId: 'user-1' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'CONTAINER_MANAGER_OWNED_BY_MODULE',
        owner: { module: 'application-store', label: 'application-store' },
      }),
    });
    expect(publisher.publish).not.toHaveBeenCalled();
    expect(auditLog.log).not.toHaveBeenCalled();
  });

  it('changes the limits of a container live, with the ownership and swarm checks on the host', async () => {
    ssh.exec.mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    const result = await actions.updateContainerLimits(
      'sub-1',
      'item-1',
      'abcdef123456',
      { cpus: 0.5, memoryBytes: 268435456, pids: null },
      { userId: 'user-1' },
    );
    const command = String(ssh.exec.mock.calls[0][4]);

    expect(result).toMatchObject({ action: 'limits', resourceType: 'container', resourceId: 'abcdef123456' });
    expect(command).toContain('docker update');
    expect(command).toContain('io.decabill.owner');
    expect(command).toContain('com.docker.swarm.service.name');
  });

  it('refuses limits Docker would refuse before any SSH call', async () => {
    await expect(
      actions.updateContainerLimits(
        'sub-1',
        'item-1',
        'abcdef123456',
        { cpus: null, memoryBytes: 1024, pids: null },
        { userId: 'user-1' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(ssh.exec).not.toHaveBeenCalled();
  });

  it('never stops or removes containers a swarm manages', async () => {
    ssh.exec.mockResolvedValue({ code: 44, stdout: '', stderr: '' });

    await expect(
      actions.runContainerAction('sub-1', 'item-1', 'abcdef123456', 'stop', { userId: 'user-1' }),
    ).rejects.toMatchObject({ response: { code: 'CONTAINER_MANAGER_SWARM_TASK' } });
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('passes Docker refusals on as conflicts and publishes nothing', async () => {
    ssh.exec.mockResolvedValue({
      code: 1,
      stdout: '',
      stderr: 'Error response from daemon: remove shop_data: volume is in use\n',
    });

    await expect(
      actions.removeResource('sub-1', 'item-1', 'volume', 'shop_data', { userId: 'user-1' }),
    ).rejects.toThrow('volume is in use');
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('rejects unsafe resource ids before any SSH call', async () => {
    await expect(
      actions.removeResource('sub-1', 'item-1', 'volume', 'x; rm -rf /', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      actions.runContainerAction('sub-1', 'item-1', '$(reboot)', 'stop', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(ssh.exec).not.toHaveBeenCalled();
  });

  it('checks resource ids with the pattern of their type and removes them by the trimmed id', async () => {
    ssh.exec.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
    const image = 'sha256:' + 'a'.repeat(64);

    await actions.removeResource('sub-1', 'item-1', 'image', ` ${image} `, { userId: 'user-1' });
    await actions.removeResource('sub-1', 'item-1', 'network', 'abcdef123456', { userId: 'user-1' });
    await actions.removeResource('sub-1', 'item-1', 'volume', 'shop_data.v1', { userId: 'user-1' });

    expect(ssh.exec.mock.calls.map((call) => String(call[4]).split('\n').at(-1))).toEqual([
      `docker image rm ${image}`,
      'docker network rm abcdef123456',
      'docker volume rm shop_data.v1',
    ]);
    // Images are shared and carry no owner; volumes and networks are checked for an owner label on the host.
    expect(String(ssh.exec.mock.calls[0][4])).not.toContain('io.decabill.owner');
    expect(String(ssh.exec.mock.calls[1][4])).toContain(`docker network inspect -f`);
    expect(String(ssh.exec.mock.calls[2][4])).toContain(`docker volume inspect -f`);

    ssh.exec.mockClear();

    for (const [type, id] of [
      ['image', 'nginx:latest'],
      ['image', '$(reboot)'],
      ['network', 'shop_data'],
      ['network', 'abcdef123456;reboot'],
      ['volume', '-rf'],
      ['volume', 'a b'],
    ] as const) {
      await expect(actions.removeResource('sub-1', 'item-1', type, id, { userId: 'user-1' })).rejects.toThrow(
        `Invalid ${type} id`,
      );
    }

    expect(ssh.exec).not.toHaveBeenCalled();
  });
});
