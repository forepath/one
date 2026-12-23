import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { ContainerManagerComposeService } from './container-manager-compose.service';

describe('ContainerManagerComposeService', () => {
  const target = { item: { id: 'item-1' }, ownerUserId: 'user-1', host: '203.0.113.5', privateKey: 'KEY' };
  const lsDemo = JSON.stringify([{ Name: 'demo', Status: 'running(2)', ConfigFiles: '/srv/demo/compose.yaml' }]);
  let containerManager: Record<string, jest.Mock>;
  let ssh: Record<string, jest.Mock>;
  let projects: Record<string, jest.Mock>;
  let service: ContainerManagerComposeService;

  beforeEach(() => {
    ssh = { exec: jest.fn() };
    containerManager = {
      resolveHostTarget: jest.fn().mockResolvedValue(target),
      // The host runner (node agent or SSH) is ContainerManagerService's; here it forwards to one exec mock.
      runOnHost: jest.fn((_item: unknown, command: string, _timeoutMs?: number, _waitMs?: number, input?: string) =>
        ssh['exec'](target.host, 22, 'root', target.privateKey, command, input !== undefined ? { input } : {}),
      ),
      recordAction: jest.fn().mockResolvedValue(undefined),
      ownerOf: jest.fn((module: string) => ({
        module,
        label: module === 'application-store' ? 'Application Store' : module,
      })),
    };
    projects = {
      findByItemAndName: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue(undefined),
      markDeployed: jest.fn(),
      delete: jest.fn(),
      findOwnedByItem: jest.fn().mockResolvedValue([]),
      deleteOwned: jest.fn(),
    };
    service = new ContainerManagerComposeService(containerManager as never, projects as never);
  });

  const commands = () => ssh['exec'].mock.calls.map((call) => call[4] as string);

  it('creates new projects under /opt/compose and stores the files', async () => {
    ssh['exec']
      .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    const result = await service.create(
      'sub-1',
      'item-1',
      { name: 'shop', composeYaml: 'services: {}', env: 'A=1', pull: true },
      { userId: 'user-1' },
    );

    expect(commands()[1]).toContain(`-f '/opt/compose/shop/compose.yaml' up -d`);
    // File contents travel on stdin only.
    expect(commands()[1]).not.toContain(Buffer.from('services: {}').toString('base64'));
    expect(ssh['exec'].mock.calls[1][5]).toEqual(
      expect.objectContaining({
        input: `${Buffer.from('services: {}').toString('base64')}\n${Buffer.from('A=1').toString('base64')}\n`,
      }),
    );
    expect(ssh['exec'].mock.calls[0][5]).not.toHaveProperty('input');
    expect(projects['upsert']).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'shop', directory: '/opt/compose/shop', managed: true, envFile: 'A=1' }),
    );
    expect(containerManager['recordAction']).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      'user-1',
      { userId: 'user-1' },
      {
        action: 'create',
        resourceType: 'compose',
        resourceId: 'shop',
      },
    );
    expect(result.action).toBe('create');
  });

  it('refuses existing names and invalid names', async () => {
    ssh['exec'].mockResolvedValue({ code: 0, stdout: lsDemo, stderr: '' });

    await expect(
      service.create('sub-1', 'item-1', { name: 'demo', composeYaml: 'x' }, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.create('sub-1', 'item-1', { name: '../etc', composeYaml: 'x' }, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports invalid compose files as 400 and stores nothing', async () => {
    ssh['exec']
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 3, stdout: '', stderr: 'services.web Additional property imge is not allowed' });

    await expect(
      service.update('sub-1', 'item-1', 'demo', { composeYaml: 'services: {}' }, { userId: 'user-1' }),
    ).rejects.toThrow('imge is not allowed');
    expect(projects['upsert']).not.toHaveBeenCalled();
    expect(containerManager['recordAction']).not.toHaveBeenCalled();
  });

  it('redeploys with force recreate and the chosen options', async () => {
    ssh['exec']
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    await service.redeploy('sub-1', 'item-1', 'demo', { pull: true, renewVolumes: true }, { userId: 'user-1' });

    expect(commands()[1]).toContain('pull --quiet');
    expect(commands()[1]).toContain('up -d --remove-orphans --force-recreate --renew-anon-volumes');
    expect(projects['markDeployed']).toHaveBeenCalledWith('item-1', 'demo', expect.any(Date));
  });

  it('removes with volumes only when asked and keeps foreign directories', async () => {
    ssh['exec']
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    await service.remove('sub-1', 'item-1', 'demo', { volumes: true }, { userId: 'user-1' });

    expect(commands()[1]).toContain('down --remove-orphans --volumes');
    expect(commands()[1]).not.toContain('rm -rf');
    expect(projects['delete']).toHaveBeenCalledWith('item-1', 'demo');
  });

  it('answers 404 for unknown projects and reads files of known ones', async () => {
    ssh['exec'].mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' });
    await expect(service.getFiles('sub-1', 'item-1', 'nope', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    ssh['exec'].mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' }).mockResolvedValueOnce({
      code: 0,
      stdout: `@@compose\n${Buffer.from('services: {}').toString('base64')}\n@@env\n\n`,
      stderr: '',
    });

    await expect(service.getFiles('sub-1', 'item-1', 'demo', { userId: 'user-1' })).resolves.toEqual(
      expect.objectContaining({
        name: 'demo',
        directory: '/srv/demo',
        editable: true,
        composeYaml: 'services: {}',
        env: '',
      }),
    );
  });

  describe('ownership', () => {
    const owner = { module: 'application-store', ref: 'inst-1' };
    const ownedTarget = { subscriptionId: 'sub-1', itemId: 'item-1', item: target.item, ownerUserId: 'user-1' };
    const lsShop = JSON.stringify([
      { Name: 'as-shop', Status: 'running(1)', ConfigFiles: '/opt/compose/as-shop/compose.yaml' },
    ]);
    const storedOwned = {
      name: 'as-shop',
      directory: '/opt/compose/as-shop',
      managed: true,
      ownerModule: 'application-store',
      ownerRef: 'inst-1',
      origin: null,
    };

    it('refuses Container Manager edits, redeploys and removals of owned projects', async () => {
      ssh['exec'].mockResolvedValue({ code: 0, stdout: lsShop, stderr: '' });
      projects['findByItemAndName'].mockResolvedValue(storedOwned);

      for (const call of [
        () => service.update('sub-1', 'item-1', 'as-shop', { composeYaml: 'services: {}' }, { userId: 'user-1' }),
        () => service.redeploy('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' }),
        () => service.remove('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'CONTAINER_MANAGER_OWNED_BY_MODULE' }),
        });
      }

      // Only the project lookups ran; nothing was deployed or removed.
      expect(commands().every((command) => command.startsWith('docker compose ls'))).toBe(true);
    });

    it('maps a host-side owner label refusal to the owned error', async () => {
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
        .mockResolvedValueOnce({ code: 42, stdout: '', stderr: 'owned:application-store\n' });

      await expect(service.redeploy('sub-1', 'item-1', 'demo', {}, { userId: 'user-1' })).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'CONTAINER_MANAGER_OWNED_BY_MODULE',
          owner: { module: 'application-store', label: 'Application Store' },
        }),
      });
      expect(commands()[1]).toContain('io.decabill.owner');
    });

    it('rejects user composes that set the reserved owner labels', async () => {
      await expect(
        service.create(
          'sub-1',
          'item-1',
          { name: 'fake', composeYaml: 'services:\n  a:\n    labels:\n      io.decabill.owner: application-store' },
          { userId: 'user-1' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(ssh['exec']).not.toHaveBeenCalled();
    });

    it('stores the informational origin of prefilled projects without making them owned', async () => {
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await service.create(
        'sub-1',
        'item-1',
        { name: 'kuma', composeYaml: 'services: {}', origin: 'application-store:uptime-kuma@1.0.0' },
        { userId: 'user-1' },
      );

      expect(projects['upsert']).toHaveBeenCalledWith(
        expect.objectContaining({ origin: 'application-store:uptime-kuma@1.0.0', ownerModule: null, ownerRef: null }),
      );
    });

    it('deploys owned projects with the owner allowed through the host guard', async () => {
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await service.deployOwned(ownedTarget as never, owner, {
        name: 'as-shop',
        composeYaml: 'services:\n  a:\n    labels:\n      io.decabill.owner: application-store',
        env: 'A=1',
      });

      expect(commands()[1]).toContain(`''|'<no value>'|application-store)`);
      expect(projects['upsert']).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'as-shop',
          ownerModule: 'application-store',
          ownerRef: 'inst-1',
          managed: true,
        }),
      );
    });

    it('refuses owned deployments over projects of others and invalid owners', async () => {
      ssh['exec'].mockResolvedValue({ code: 0, stdout: lsDemo, stderr: '' });

      await expect(
        service.deployOwned(ownedTarget as never, owner, { name: 'demo', composeYaml: 'services: {}', env: '' }),
      ).rejects.toBeInstanceOf(ConflictException);

      projects['findByItemAndName'].mockResolvedValue({ ...storedOwned, ownerRef: 'inst-2' });
      ssh['exec'].mockResolvedValue({ code: 0, stdout: lsShop, stderr: '' });

      await expect(
        service.deployOwned(ownedTarget as never, owner, { name: 'as-shop', composeYaml: 'services: {}', env: '' }),
      ).rejects.toBeInstanceOf(ConflictException);

      for (const bad of [
        { module: 'container-manager', ref: 'x' },
        { module: 'Bad Module', ref: 'x' },
        { module: 'application-store', ref: '../x' },
      ]) {
        await expect(
          service.deployOwned(ownedTarget as never, bad, { name: 'as-shop', composeYaml: 'services: {}', env: '' }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });

    it('removes owned projects and only drops the row when the host has none', async () => {
      projects['findByItemAndName'].mockResolvedValue(storedOwned);
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await service.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

      expect(commands()[1]).toContain('down --remove-orphans --volumes');
      expect(commands()[1]).toContain(`rm -rf -- '/opt/compose/as-shop'`);
      expect(projects['delete']).toHaveBeenCalledWith('item-1', 'as-shop');

      ssh['exec'].mockReset().mockResolvedValue({ code: 0, stdout: '[]', stderr: '' });
      projects['delete'].mockClear();

      await service.removeOwned(ownedTarget as never, owner, 'as-shop', {});

      expect(commands()).toHaveLength(1);
      expect(projects['delete']).toHaveBeenCalledWith('item-1', 'as-shop');
    });

    it('returns the owner and origin with the files', async () => {
      projects['findByItemAndName'].mockResolvedValue(storedOwned);
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '@@compose\n\n@@env\n\n', stderr: '' });

      const files = await service.getFiles('sub-1', 'item-1', 'as-shop', { userId: 'user-1' });

      expect(files.owner).toEqual({ module: 'application-store', label: 'Application Store' });
      expect(files.origin).toBeNull();
    });
  });
});
