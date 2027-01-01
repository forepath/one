import { BadRequestException, NotFoundException } from '@nestjs/common';

import { NodeExecutionService } from '../../../services/node-execution.service';
import { inBackground } from '../utils/background-work.utils';

import { ContainerManagerService } from './container-manager.service';

describe('ContainerManagerService', () => {
  const subscriptionsRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const subscriptionItemsRepository = {
    findByIdAndSubscriptionId: jest.fn(),
  };
  const subscriptionAddonsRepository = {
    findActiveBySubscriptionId: jest.fn(),
  };
  const servicePlansRepository = {
    findByIdOrThrow: jest.fn(),
  };
  const sshExecutor = {
    waitUntilReachable: jest.fn().mockResolvedValue(undefined),
    exec: jest.fn(),
  };
  const addonModuleRegistry = {
    has: jest.fn().mockReturnValue(true),
    get: jest.fn().mockReturnValue(undefined),
  };
  const billingNotificationPublisher = {
    publish: jest.fn(),
  };
  const samplesRepository = {
    findLatestPoints: jest.fn().mockResolvedValue([]),
  };
  const summariesRepository = {
    findByItemId: jest.fn().mockResolvedValue(null),
  };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const dockerService = { isInstalling: jest.fn().mockReturnValue(false), startEnsureDocker: jest.fn() };
  const service = new ContainerManagerService(
    subscriptionsRepository as never,
    subscriptionItemsRepository as never,
    subscriptionAddonsRepository as never,
    servicePlansRepository as never,
    new NodeExecutionService(sshExecutor as never),
    addonModuleRegistry as never,
    billingNotificationPublisher as never,
    samplesRepository as never,
    summariesRepository as never,
    auditLog as never,
    dockerService as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    addonModuleRegistry.has.mockReturnValue(true);
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'active',
    });
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      {
        status: 'active',
        addon: {
          id: 'addon-1',
          key: 'container-manager',
          moduleKey: 'container-manager',
          implementationType: 'module',
          name: 'Containers',
        },
      },
    ]);
    subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: '1.2.3.4' },
    });
  });

  it('jobs ask a server that does not answer once, requests always', async () => {
    const item = { id: 'item-off', sshPrivateKey: 'KEY', serverInfoSnapshot: { publicIp: '1.2.3.4' } } as never;
    const ask = async () => await service.runOnHost(item, 'true');

    sshExecutor.waitUntilReachable.mockRejectedValue(
      new Error('Timed out waiting for SSH on 1.2.3.4:22 after 60000ms'),
    );
    await expect(inBackground(ask)).rejects.toThrow('Timed out');
    await expect(inBackground(ask)).rejects.toThrow('does not answer');
    expect(sshExecutor.waitUntilReachable).toHaveBeenCalledTimes(1);
    await expect(ask()).rejects.toThrow('Timed out');
    expect(sshExecutor.waitUntilReachable).toHaveBeenCalledTimes(2);
    sshExecutor.waitUntilReachable.mockResolvedValue(undefined);
    sshExecutor.exec.mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });
    service.serverIsBack('item-off');
    await expect(inBackground(ask)).resolves.toMatchObject({ code: 0 });
  });

  it('lists containers via SSH docker commands', async () => {
    sshExecutor.exec
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ ID: 'abcdef123456', Names: 'web', Image: 'nginx', State: 'running', Status: 'Up 1 minute' })}\n`,
        stderr: '',
      })
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ Name: 'web', CPUPerc: '1.5%', MemPerc: '10%', MemUsage: '10MiB / 100MiB', BlockIO: '1kB / 2kB', NetIO: '3kB / 4kB' })}\n`,
        stderr: '',
      });

    const result = await service.listContainers('sub-1', 'item-1', { userId: 'user-1' });

    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].name).toBe('web');
    expect(result.containers[0].stats?.cpuPercent).toBe(1.5);
    expect(summariesRepository.findByItemId).not.toHaveBeenCalled();
  });

  it('rejects when Container Manager addon is not active', async () => {
    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([]);

    await expect(service.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects ownership mismatch for customers', async () => {
    await expect(service.listContainers('sub-1', 'item-1', { userId: 'other' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects canceled subscriptions', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'canceled',
    });

    await expect(service.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('allows pending withdrawal when the item is still provisioned', async () => {
    subscriptionsRepository.findByIdOrThrow.mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: 'pending_withdrawal',
    });
    sshExecutor.exec
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ ID: 'abcdef123456', Names: 'web', Image: 'nginx', State: 'running', Status: 'Up 1 minute' })}\n`,
        stderr: '',
      })
      .mockResolvedValueOnce({
        code: 0,
        stdout: `${JSON.stringify({ Name: 'web', CPUPerc: '1.5%', MemPerc: '10%', MemUsage: '10MiB / 100MiB', BlockIO: '1kB / 2kB', NetIO: '3kB / 4kB' })}\n`,
        stderr: '',
      });

    const result = await service.listContainers('sub-1', 'item-1', { userId: 'user-1' });

    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].name).toBe('web');
  });

  it('rejects non-active provisioning items', async () => {
    subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'pending',
      serverInfoSnapshot: { publicIp: '1.2.3.4' },
    });

    await expect(service.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects invalid public IP values', async () => {
    subscriptionItemsRepository.findByIdAndSubscriptionId.mockResolvedValue({
      id: 'item-1',
      sshPrivateKey: 'KEY',
      providerReference: 'srv-1',
      provisioningStatus: 'active',
      serverInfoSnapshot: { publicIp: 'evil.example;rm -rf /' },
    });

    await expect(service.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects invalid container ids for stats history', async () => {
    await expect(
      service.getStatsHistory('sub-1', 'item-1', 'web;rm -rf /', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(sshExecutor.exec).not.toHaveBeenCalled();
  });

  it('reads stats history from postgres without listing containers', async () => {
    const points = [
      {
        timestamp: '2026-08-17T12:00:00.000Z',
        cpuPercent: 1,
        memoryPercent: 2,
        memoryUsageBytes: 3,
        memoryLimitBytes: 4,
        blockReadBytes: 5,
        blockWriteBytes: 6,
        networkRxBytes: 7,
        networkTxBytes: 8,
      },
    ];

    samplesRepository.findLatestPoints.mockResolvedValue(points);

    const result = await service.getStatsHistory('sub-1', 'item-1', 'abcdef123456', { userId: 'user-1' });

    expect(result).toEqual({ containerId: 'abcdef123456', points });
    expect(samplesRepository.findLatestPoints).toHaveBeenCalledWith('item-1', 'abcdef123456', 60);
    expect(sshExecutor.exec).not.toHaveBeenCalled();
    expect(sshExecutor.waitUntilReachable).not.toHaveBeenCalled();
  });

  it('finds the history of a full container id under the short id the collector stores', async () => {
    const fullId = 'a'.repeat(64);
    const result = await service.getStatsHistory('sub-1', 'item-1', fullId, { userId: 'user-1' });

    expect(samplesRepository.findLatestPoints).toHaveBeenCalledWith('item-1', 'a'.repeat(12), expect.any(Number));
    expect(result.containerId).toBe(fullId);
  });

  it('collects container logs via docker logs', async () => {
    sshExecutor.exec.mockResolvedValueOnce({
      code: 0,
      stdout: '2026-08-15T10:00:00.000000000Z hello\n2026-08-15T10:00:01.000000000Z world\n',
      stderr: '',
    });

    const result = await service.getLogs('sub-1', 'item-1', 'abcdef123456', { userId: 'user-1', tail: 50 });

    expect(result.containerId).toBe('abcdef123456');
    expect(result.tail).toBe(50);
    expect(result.lines).toEqual(['2026-08-15T10:00:00.000000000Z hello', '2026-08-15T10:00:01.000000000Z world']);
    expect(result.truncated).toBe(false);
    expect(sshExecutor.exec).toHaveBeenCalledWith(
      '1.2.3.4',
      22,
      'root',
      'KEY',
      'docker logs --timestamps --tail 50 abcdef123456 2>&1',
      expect.objectContaining({ subscriptionItemId: 'item-1' }),
    );
  });

  it('lists every Docker resource in one SSH command', async () => {
    sshExecutor.exec.mockResolvedValue({
      code: 0,
      stdout: [
        '@@ps',
        JSON.stringify({ Names: 'shop-web', Status: 'Up 2 hours', State: 'running', Image: 'nginx' }),
        '@@inspect',
        JSON.stringify([
          {
            Id: 'a'.repeat(64),
            Name: '/shop-web',
            Image: 'sha256:' + 'b'.repeat(64),
            State: { Status: 'running', StartedAt: '2026-12-14T10:00:00Z' },
            Config: { Image: 'nginx', Labels: { 'com.docker.compose.project': 'shop' } },
            NetworkSettings: { Networks: { shop_default: {} }, Ports: {} },
            Mounts: [],
          },
        ]),
        '@@stats',
        '@@images',
        JSON.stringify({ ID: 'sha256:' + 'b'.repeat(64), Repository: 'nginx', Tag: 'latest', Size: '188MB' }),
        '@@volumes',
        '[]',
        '@@networks',
        '[]',
      ].join('\n'),
      stderr: '',
    });

    const result = await service.listResources('sub-1', 'item-1', { userId: 'user-1' });

    expect(sshExecutor.exec).toHaveBeenCalledTimes(1);
    expect(result.containers[0]).toEqual(expect.objectContaining({ name: 'shop-web', composeProject: 'shop' }));
    expect(result.composeProjects).toEqual([expect.objectContaining({ name: 'shop', runningCount: 1 })]);
    expect(result.images[0]?.containerIds).toEqual(['a'.repeat(64)]);
  });

  it('marks projects whose owner does not exist any more, and only those', async () => {
    const container = (project: string, id: string, labels: object) => ({
      Id: id.repeat(64),
      Name: `/${project}-${id}`,
      State: { Status: 'running' },
      Config: { Image: 'x', Labels: { 'com.docker.compose.project': project, ...labels } },
    });
    const of = (ref: string, module = 'application-store') => ({
      'io.decabill.owner': module,
      'io.decabill.owner-ref': ref,
    });

    sshExecutor.exec.mockResolvedValue({
      code: 0,
      stdout: `@@inspect\n${JSON.stringify([
        container('as-gone', '1', of('gone')),
        container('as-here', '2', of('here')),
        container('as-mixed', '3', of('gone')),
        container('as-mixed', '4', {}),
        container('other', '5', of('gone', 'other-addon')),
        container('shop', '6', {}),
      ])}\n@@volumes\n[]\n@@networks\n[]\n`,
      stderr: '',
    });

    const leftOver = async () =>
      (await service.listResources('sub-1', 'item-1', { userId: 'user-1' })).composeProjects
        .filter(({ owner }) => owner?.leftOver)
        .map(({ name }) => name);

    // No add-on said how to ask it.
    await expect(leftOver()).resolves.toEqual([]);

    const lookup = jest.fn(async (_item: string, _project: string, refs: readonly string[]) => refs.includes('here'));

    service.registerOwnerLookup('application-store', lookup);
    await expect(leftOver()).resolves.toEqual(['as-gone']);
    expect(lookup).toHaveBeenCalledWith('item-1', 'as-gone', ['gone']);

    // In doubt it belongs to somebody.
    lookup.mockRejectedValue(new Error('no database'));
    await expect(leftOver()).resolves.toEqual([]);
  });

  it('reports a host without Docker with its own code', async () => {
    sshExecutor.exec.mockResolvedValue({ code: 127, stdout: '@@ps\n', stderr: 'sh: 1: docker: not found' });

    await expect(service.listResources('sub-1', 'item-1', { userId: 'user-1' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DOCKER_NOT_INSTALLED', installing: false }),
    });
    expect(billingNotificationPublisher.publish).not.toHaveBeenCalled();
  });

  it('reports a stopped Docker daemon instead of an empty host', async () => {
    sshExecutor.exec.mockResolvedValue({ code: 125, stdout: '', stderr: 'docker: daemon not reachable' });

    await expect(service.listResources('sub-1', 'item-1', { userId: 'user-1' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DOCKER_NOT_RUNNING' }),
    });
  });

  it('starts the Docker setup in the background and audits it once', async () => {
    dockerService.startEnsureDocker.mockReturnValue(true);

    await expect(service.installDocker('sub-1', 'item-1', { userId: 'user-1' })).resolves.toEqual({ started: true });
    expect(dockerService.startEnsureDocker).toHaveBeenCalledWith(
      { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' },
      expect.any(Function),
    );
    expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'container_manager.docker.install' }));
  });

  it('runs container actions, audits them and publishes addon.action_performed', async () => {
    sshExecutor.exec.mockResolvedValue({ code: 0, stdout: '', stderr: '' });

    const result = await service.runContainerAction('sub-1', 'item-1', 'abcdef123456', 'restart', {
      userId: 'user-1',
    });

    expect(sshExecutor.exec).toHaveBeenCalledWith(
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
    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'addon.action_performed',
      expect.objectContaining({ moduleKey: 'container-manager', action: 'restart', resourceId: 'abcdef123456' }),
      'user-1',
    );
  });

  it('refuses actions on resources another add-on owns (host-side label check) and publishes nothing', async () => {
    sshExecutor.exec.mockResolvedValue({ code: 42, stdout: '', stderr: 'owned:application-store\n' });

    await expect(
      service.runContainerAction('sub-1', 'item-1', 'abcdef123456', 'stop', { userId: 'user-1' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'CONTAINER_MANAGER_OWNED_BY_MODULE',
        owner: { module: 'application-store', label: 'application-store' },
      }),
    });
    expect(billingNotificationPublisher.publish).not.toHaveBeenCalled();
    expect(auditLog.log).not.toHaveBeenCalled();
  });

  it('changes the limits of a container live, with the ownership and swarm checks on the host', async () => {
    sshExecutor.exec.mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    const result = await service.updateContainerLimits(
      'sub-1',
      'item-1',
      'abcdef123456',
      { cpus: 0.5, memoryBytes: 268435456, pids: null },
      { userId: 'user-1' },
    );
    const command = String(sshExecutor.exec.mock.calls[0][4]);

    expect(result).toMatchObject({ action: 'limits', resourceType: 'container', resourceId: 'abcdef123456' });
    expect(command).toContain('docker update');
    expect(command).toContain('io.decabill.owner');
    expect(command).toContain('com.docker.swarm.service.name');
  });

  it('refuses limits Docker would refuse before any SSH call', async () => {
    await expect(
      service.updateContainerLimits(
        'sub-1',
        'item-1',
        'abcdef123456',
        { cpus: null, memoryBytes: 1024, pids: null },
        { userId: 'user-1' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(sshExecutor.exec).not.toHaveBeenCalled();
  });

  it('never stops or removes containers a swarm manages', async () => {
    sshExecutor.exec.mockResolvedValue({ code: 44, stdout: '', stderr: '' });

    await expect(
      service.runContainerAction('sub-1', 'item-1', 'abcdef123456', 'stop', { userId: 'user-1' }),
    ).rejects.toMatchObject({ response: { code: 'CONTAINER_MANAGER_SWARM_TASK' } });
    expect(billingNotificationPublisher.publish).not.toHaveBeenCalled();
  });

  it('passes Docker refusals on as conflicts and publishes nothing', async () => {
    sshExecutor.exec.mockResolvedValue({
      code: 1,
      stdout: '',
      stderr: 'Error response from daemon: remove shop_data: volume is in use\n',
    });

    await expect(
      service.removeResource('sub-1', 'item-1', 'volume', 'shop_data', { userId: 'user-1' }),
    ).rejects.toThrow('volume is in use');
    expect(billingNotificationPublisher.publish).not.toHaveBeenCalled();
  });

  it('rejects unsafe resource ids before any SSH call', async () => {
    await expect(
      service.removeResource('sub-1', 'item-1', 'volume', 'x; rm -rf /', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.runContainerAction('sub-1', 'item-1', '$(reboot)', 'stop', { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(sshExecutor.exec).not.toHaveBeenCalled();
  });

  it('checks resource ids with the pattern of their type and removes them by the trimmed id', async () => {
    sshExecutor.exec.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
    const image = 'sha256:' + 'a'.repeat(64);

    await service.removeResource('sub-1', 'item-1', 'image', ` ${image} `, { userId: 'user-1' });
    await service.removeResource('sub-1', 'item-1', 'network', 'abcdef123456', { userId: 'user-1' });
    await service.removeResource('sub-1', 'item-1', 'volume', 'shop_data.v1', { userId: 'user-1' });

    expect(sshExecutor.exec.mock.calls.map((call) => String(call[4]).split('\n').at(-1))).toEqual([
      `docker image rm ${image}`,
      'docker network rm abcdef123456',
      'docker volume rm shop_data.v1',
    ]);
    // Images are shared and carry no owner; volumes and networks are checked for an owner label on the host.
    expect(String(sshExecutor.exec.mock.calls[0][4])).not.toContain('io.decabill.owner');
    expect(String(sshExecutor.exec.mock.calls[1][4])).toContain(`docker network inspect -f`);
    expect(String(sshExecutor.exec.mock.calls[2][4])).toContain(`docker volume inspect -f`);

    sshExecutor.exec.mockClear();

    for (const [type, id] of [
      ['image', 'nginx:latest'],
      ['image', '$(reboot)'],
      ['network', 'shop_data'],
      ['network', 'abcdef123456;reboot'],
      ['volume', '-rf'],
      ['volume', 'a b'],
    ] as const) {
      await expect(service.removeResource('sub-1', 'item-1', type, id, { userId: 'user-1' })).rejects.toThrow(
        `Invalid ${type} id`,
      );
    }

    expect(sshExecutor.exec).not.toHaveBeenCalled();
  });
  it('rejects invalid container ids for logs', async () => {
    await expect(service.getLogs('sub-1', 'item-1', '../etc/passwd', { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('maps collection failures to BadRequest and publishes notification', async () => {
    sshExecutor.exec.mockRejectedValue(new Error('boom'));
    servicePlansRepository.findByIdOrThrow.mockResolvedValue({ id: 'plan-1', name: 'Plan' });

    await expect(service.listContainers('sub-1', 'item-1', { userId: 'user-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(billingNotificationPublisher.publish).toHaveBeenCalledWith(
      'addon.collection_failed',
      expect.objectContaining({ subscriptionId: 'sub-1', itemId: 'item-1' }),
      'user-1',
    );
  });
});
