import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { InlineComposeFilesService } from '../utils/__fixtures__/compose-files';

import { ContainerManagerComposeService } from './container-manager-compose.service';

describe('ContainerManagerComposeService', () => {
  const target = { item: { id: 'item-1' }, ownerUserId: 'user-1', host: '203.0.113.5', privateKey: 'KEY' };
  const lsDemo = JSON.stringify([{ Name: 'demo', Status: 'running(2)', ConfigFiles: '/srv/demo/compose.yaml' }]);
  let containerManager: Record<string, jest.Mock>;
  let ssh: Record<string, jest.Mock>;
  let projects: Record<string, jest.Mock>;
  let service: ContainerManagerComposeService;
  /** What the containers of the project say about their owner. */
  let owners: string;
  let known: Set<string>;

  beforeEach(() => {
    ssh = { exec: jest.fn() };
    owners = '/\n';
    known = new Set(['inst-1', 'inst-2']);
    containerManager = {
      resolveHostTarget: jest.fn().mockResolvedValue(target),
      // The host runner (node agent or SSH) is ContainerManagerService's; here it forwards to one exec mock.
      runOnHost: jest.fn((_item: unknown, command: string, _timeoutMs?: number, _waitMs?: number, input?: string) =>
        command.endsWith('sort -u')
          ? Promise.resolve({ code: 0, stdout: owners, stderr: '' })
          : ssh['exec'](target.host, 22, 'root', target.privateKey, command, input !== undefined ? { input } : {}),
      ),
      areLeftOver: jest.fn(
        async (_item: string, _name: string, refs: Array<{ ref: string }>) =>
          refs.length > 0 && !refs.some(({ ref }) => known.has(ref)),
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
      claim: jest.fn().mockResolvedValue(true),
      markDeployed: jest.fn(),
      delete: jest.fn(),
      findOwnedByItem: jest.fn().mockResolvedValue([]),
      deleteOwned: jest.fn(),
    };
    service = new ContainerManagerComposeService(
      containerManager as never,
      projects as never,
      new InlineComposeFilesService(),
    );
  });

  const commands = () => ssh['exec'].mock.calls.map((call) => call[4] as string);

  it('creates new projects under /opt/compose and stores the files', async () => {
    ssh['exec']
      .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    const result = await service.create(
      'sub-1',
      'item-1',
      { name: 'shop', composeYaml: 'services: {}', env: 'A=1', pull: true },
      { userId: 'user-1' },
    );

    expect(projects['claim'].mock.invocationCallOrder[0]).toBeLessThan(ssh['exec'].mock.invocationCallOrder[2]);
    expect(commands()[2]).toContain(`-f '/opt/compose/shop/compose.yaml' up -d`);
    // File contents travel on stdin only.
    expect(commands()[2]).not.toContain(Buffer.from('services: {}').toString('base64'));
    expect(ssh['exec'].mock.calls[2][5]).toEqual(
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

  it('writes limits into the compose file, keeping comments and .env, and applies it', async () => {
    const yaml = '# shop\nservices:\n  web:\n    image: nginx # pinned later\n';
    const read = {
      code: 0,
      stdout: `@@compose\n${Buffer.from(yaml).toString('base64')}\n@@env\n${Buffer.from('A=1').toString('base64')}\n`,
      stderr: '',
    };

    ssh['exec']
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce(read)
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    await service.updateLimits(
      'sub-1',
      'item-1',
      'demo',
      { services: { web: { cpus: 0.5, memoryBytes: 268435456, pids: 200 } } } as never,
      { userId: 'user-1' },
    );

    const saved = projects['upsert'].mock.calls[0][0];

    expect(saved.composeYaml).toContain('# shop');
    expect(saved.composeYaml).toContain('# pinned later');
    expect(saved.composeYaml).toMatch(/limits:\s+cpus: ['"]0\.5['"]\s+memory: 256M\s+pids: 200/);
    expect(saved.envFile).toBe('A=1');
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

  it('deletes only the folder it created', async () => {
    const ls = (directory: string) => ({
      code: 0,
      stdout: JSON.stringify([{ Name: 'shop', Status: 'x', ConfigFiles: `${directory}/compose.yaml` }]),
      stderr: '',
    });

    projects['findByItemAndName'].mockResolvedValue({ name: 'shop', managed: true, ownerModule: null });

    for (const [directory, expected] of [
      ['/opt/compose/shared', false],
      ['/opt/compose/shop', true],
    ] as const) {
      ssh['exec']
        .mockReset()
        .mockResolvedValueOnce(ls(directory))
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });
      await service.remove('sub-1', 'item-1', 'shop', {}, { userId: 'user-1' });
      expect(commands()[1].includes('rm -rf')).toBe(expected);
    }
  });

  it('looks at the folder again when the record is of a project that was only edited here', async () => {
    const none = { code: 0, stdout: '[]', stderr: '' };
    const create = () =>
      service.create('sub-1', 'item-1', { name: 'shop', composeYaml: 'services: {}' }, { userId: 'user-1' });

    projects['findByItemAndName'].mockResolvedValue({ name: 'shop', managed: false, ownerModule: null });
    ssh['exec'].mockResolvedValueOnce(none).mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'is not empty' });
    await expect(create()).rejects.toThrow('is not empty');
    expect(commands()).toHaveLength(2);
    expect(projects['delete']).not.toHaveBeenCalled();

    ssh['exec'].mockReset().mockResolvedValueOnce(none).mockResolvedValue({ code: 0, stdout: '', stderr: '' });
    await create();
    expect(projects['delete']).toHaveBeenCalledWith('item-1', 'shop');
    expect(projects['claim']).toHaveBeenCalledWith(expect.objectContaining({ managed: true }));
  });

  it('forgets a project that was removed on the server', async () => {
    const remove = () => service.remove('sub-1', 'item-1', 'shop', {}, { userId: 'user-1' });
    const none = { code: 0, stdout: '[]', stderr: '' };

    ssh['exec'].mockResolvedValue(none);
    await expect(remove()).rejects.toBeInstanceOf(NotFoundException);

    projects['findByItemAndName'].mockResolvedValue({ name: 'shop', managed: false, composeYaml: 'a: 1' });
    ssh['exec'].mockClear();
    await remove();
    expect(commands()).toHaveLength(1);
    expect(projects['delete']).toHaveBeenCalledTimes(1);

    // Its own files go as well, unless somebody changed them.
    projects['findByItemAndName'].mockResolvedValue({ name: 'shop', managed: true, composeYaml: 'a: 1' });
    ssh['exec'].mockClear();
    await remove();
    expect(commands()[1]).toMatch(/cmp -s - '\/opt\/compose\/shop\/compose.yaml' \|\| exit 0; rm -f/);

    // Not when an add-on still has it, nor when it is there but cannot be used.
    projects['delete'].mockClear();
    projects['findByItemAndName'].mockResolvedValue({
      name: 'shop',
      ownerModule: 'application-store',
      ownerRef: 'inst-1',
    });
    await expect(remove()).rejects.toBeInstanceOf(ConflictException);
    projects['findByItemAndName'].mockResolvedValue({ name: 'shop', managed: true, composeYaml: 'a: 1' });
    ssh['exec'].mockResolvedValue({
      code: 0,
      stdout: JSON.stringify([{ Name: 'shop', ConfigFiles: '/srv/my shop/compose.yaml' }]),
      stderr: '',
    });
    await expect(remove()).rejects.toBeInstanceOf(NotFoundException);
    expect(projects['delete']).not.toHaveBeenCalled();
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

    it('refuses user composes that declare or join a network of an application in a swarm', async () => {
      for (const network of [
        'x: { external: true, name: decabill-swarm-web-1 }',
        'x: { external: true, name: "${N}" }',
        'decabill-swarm-web-1: { external: true }',
        'x: { driver: overlay, name: decabill-swarm-web-1 }',
      ]) {
        ssh['exec'].mockResolvedValue({ code: 0, stdout: '[]', stderr: '' });

        await expect(
          service.create(
            'sub-1',
            'item-1',
            {
              name: 'mine',
              composeYaml: `services: {}\nnetworks:\n  ${network}\n`,
              env: 'N=decabill-swarm-web-1',
            } as never,
            { userId: 'user-1' },
          ),
        ).rejects.toThrow(/decabill-swarm-web-1/);
      }

      expect(projects['upsert']).not.toHaveBeenCalled();
    });

    it('stores the informational origin of prefilled projects without making them owned', async () => {
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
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
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await service.deployOwned(ownedTarget as never, owner, {
        name: 'as-shop',
        composeYaml: 'services:\n  a:\n    labels:\n      io.decabill.owner: application-store',
        env: 'A=1',
      });

      expect(commands()[2]).toContain(`grep -cxF -e 'application-store/inst-1' ||`);
      expect(projects['upsert']).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'as-shop',
          ownerModule: 'application-store',
          ownerRef: 'inst-1',
          managed: true,
        }),
      );
    });

    it('lets the owner repeat a first deployment that failed halfway', async () => {
      const deploy = () =>
        service.deployOwned(ownedTarget as never, owner, { name: 'as-shop', composeYaml: 'services: {}', env: '' });

      // Nothing on the host afterwards: nothing is remembered.
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'no image' })
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await expect(deploy()).rejects.toBeInstanceOf(ConflictException);
      expect(projects['claim']).toHaveBeenCalledWith(expect.objectContaining({ name: 'as-shop', ownerRef: 'inst-1' }));
      expect(projects['upsert']).not.toHaveBeenCalled();
      expect(projects['delete']).toHaveBeenCalledWith('item-1', 'as-shop');

      // A container that was created but did not start.
      projects['delete'].mockClear();
      ssh['exec']
        .mockReset()
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'network not found' })
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' });

      await expect(deploy()).rejects.toBeInstanceOf(ConflictException);
      expect(projects['delete']).not.toHaveBeenCalled();

      // The next attempt finds its own project.
      projects['findByItemAndName'].mockResolvedValue({ ...storedOwned, lastDeployedAt: null });
      ssh['exec']
        .mockReset()
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await expect(deploy()).resolves.toBeDefined();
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

    it('takes nothing over that is on the host without a record', async () => {
      const foreign = 'A compose project named as-shop already exists on this host';
      const input = {
        name: 'as-shop',
        composeYaml: 'services: {}\nvolumes:\n  data: {}\n  own: { name: mine }\n  other: { external: true }\n',
        env: '',
      };

      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 48, stdout: '', stderr: foreign });

      await expect(service.deployOwned(ownedTarget as never, owner, input)).rejects.toThrow(foreign);

      // The project, its volumes and its folder are looked at before anything is written.
      expect(commands()).toHaveLength(2);
      expect(commands()[1]).toContain(`'application-store/inst-1'`);
      expect(commands()[1]).toContain(`docker volume inspect 'as-shop_data'`);
      expect(commands()[1]).toContain(`docker volume inspect 'mine'`);
      expect(commands()[1]).not.toMatch(/inspect '(as-shop_)?other'/);
      expect(commands()[1]).toContain(`'/opt/compose/as-shop'`);
      expect(projects['claim']).not.toHaveBeenCalled();
      expect(projects['upsert']).not.toHaveBeenCalled();
      expect(projects['delete']).not.toHaveBeenCalled();
    });

    describe('left over from an installation that does not exist any more', () => {
      const refused = { code: 42, stdout: '', stderr: 'owned:application-store\n' };
      const done = { code: 0, stdout: '', stderr: '' };
      const found = { code: 0, stdout: lsShop, stderr: '' };
      const input = { name: 'as-shop', composeYaml: 'services: {}', env: '' };

      beforeEach(() => {
        owners = 'application-store/gone\n';
      });

      it('is removed on request, for exactly the owners that were looked up; its files stay with its data', async () => {
        for (const volumes of [false, true]) {
          ssh['exec']
            .mockReset()
            .mockResolvedValueOnce(found)
            .mockResolvedValueOnce(refused)
            .mockResolvedValueOnce(done);

          await service.remove('sub-1', 'item-1', 'as-shop', { volumes }, { userId: 'user-1' });

          expect(commands()[1]).toContain('exit 42');
          expect(commands()[2]).toContain(`grep -cxF -e 'application-store/gone' ||`);
          expect(commands()[2].includes('--volumes')).toBe(volumes);
          expect(commands()[2].includes('rm -rf')).toBe(volumes);
          expect(projects['delete']).toHaveBeenCalledWith('item-1', 'as-shop');
        }

        // With a record of the former installation as well.
        projects['findByItemAndName'].mockResolvedValue({ ...storedOwned, ownerRef: 'gone' });
        ssh['exec'].mockReset().mockResolvedValueOnce(found).mockResolvedValueOnce(refused).mockResolvedValueOnce(done);
        await expect(service.remove('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' })).resolves.toBeDefined();
      });

      it('is not, as long as somebody knows one of its owners or a container says nothing', async () => {
        for (const text of ['application-store/inst-1\napplication-store/gone\n', '/\napplication-store/gone\n', '']) {
          owners = text;
          ssh['exec'].mockReset().mockResolvedValueOnce(found).mockResolvedValueOnce(refused);

          await expect(service.remove('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' })).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'CONTAINER_MANAGER_OWNED_BY_MODULE' }),
          });
          expect(commands()).toHaveLength(2);
        }

        expect(projects['delete']).not.toHaveBeenCalled();
      });

      it('may not be changed otherwise', async () => {
        ssh['exec'].mockResolvedValueOnce(found).mockResolvedValueOnce(refused);

        await expect(service.redeploy('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' })).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'CONTAINER_MANAGER_OWNED_BY_MODULE' }),
        });
      });

      it('is not removed by a later installation of the same name', async () => {
        ssh['exec']
          .mockResolvedValueOnce(found)
          .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:all\n' });

        await service.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

        expect(commands()[1]).toContain(`grep -cxF -e 'application-store/inst-1' ||`);
        expect(commands()[1]).not.toContain('gone');
      });

      it('blocks its name with a reason, and is replaced only when the add-on asks for it', async () => {
        ssh['exec'].mockResolvedValue(found);
        await expect(service.deployOwned(ownedTarget as never, owner, input)).rejects.toThrow(/left over from/);
        expect(projects['claim']).not.toHaveBeenCalled();

        ssh['exec'].mockReset().mockResolvedValueOnce(found).mockResolvedValue(done);
        await service.deployOwned(ownedTarget as never, owner, { ...input, replaceLeftOver: true });

        const [, claim, deploy] = commands();
        const guard = `-e 'application-store/inst-1' -e 'application-store/gone' ||`;

        expect(claim).toContain(guard);
        expect(deploy).toContain(guard);
        expect(deploy).toContain(`docker compose -p 'as-shop' down --remove-orphans </dev/null`);
        expect(projects['upsert']).toHaveBeenCalledWith(expect.objectContaining({ ownerRef: 'inst-1' }));

        // Somebody knows it: never, whatever is asked for.
        owners = 'application-store/inst-2\n';
        ssh['exec']
          .mockReset()
          .mockResolvedValueOnce(found)
          .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'taken' });
        await expect(
          service.deployOwned(ownedTarget as never, owner, { ...input, replaceLeftOver: true }),
        ).rejects.toThrow('taken');
        expect(commands()[1]).not.toContain('inst-2');
      });
    });

    it('says when only some containers are in the way', async () => {
      projects['findByItemAndName'].mockResolvedValue(storedOwned);

      for (const call of [
        () =>
          service.deployOwned(ownedTarget as never, owner, { name: 'as-shop', composeYaml: 'services: {}', env: '' }),
        () => service.redeployOwned(ownedTarget as never, owner, 'as-shop', {}),
      ]) {
        ssh['exec']
          .mockReset()
          .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
          .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:some\n' });
        await expect(call()).rejects.toThrow(/remove them on the server first/);
      }
    });

    it('leaves the one a name got first alone when two ask at the same time', async () => {
      projects['claim'].mockResolvedValue(false);
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await expect(
        service.deployOwned(ownedTarget as never, owner, { name: 'as-shop', composeYaml: 'services: {}', env: '' }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(commands()).toHaveLength(2);
      expect(projects['delete']).not.toHaveBeenCalled();
      expect(projects['upsert']).not.toHaveBeenCalled();
    });

    it('removes a project only when every container of it belongs to the owner', async () => {
      const remove = () => service.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

      // Never recorded, and everything there is somebody else's: the application is forgotten, nothing else happens.
      ssh['exec']
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:all\n' });

      await expect(remove()).resolves.toBeDefined();

      const [, script] = commands();

      // The check comes before everything that changes something, and a project without containers is not its own.
      expect(script.indexOf('exit 48')).toBeGreaterThan(-1);
      expect(script.indexOf('exit 48')).toBeLessThan(script.indexOf('down'));
      expect(script.indexOf('exit 48')).toBeLessThan(script.indexOf('rm -rf'));
      expect(script).toContain('[ "$__a" -eq 0 ]');
      expect(projects['delete']).not.toHaveBeenCalled();

      // Containers of both: neither removed nor forgotten.
      projects['findByItemAndName'].mockResolvedValue(storedOwned);
      ssh['exec']
        .mockReset()
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:some\n' });

      await expect(remove()).rejects.toThrow(/do not belong to it/);
      expect(projects['delete']).not.toHaveBeenCalled();

      // Somebody else's record.
      projects['findByItemAndName'].mockResolvedValue({ ...storedOwned, ownerRef: 'inst-2' });
      ssh['exec'].mockReset();

      await expect(remove()).rejects.toBeInstanceOf(ConflictException);
      expect(ssh['exec']).not.toHaveBeenCalled();
    });

    it('keeps the folder of a project that is not where add-ons put theirs', async () => {
      projects['findByItemAndName'].mockResolvedValue(storedOwned);
      ssh['exec']
        .mockResolvedValueOnce({
          code: 0,
          stdout: JSON.stringify([{ Name: 'as-shop', Status: 'x', ConfigFiles: '/srv/mine/compose.yaml' }]),
          stderr: '',
        })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await service.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

      expect(commands()[1]).not.toContain('rm -rf');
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

  it('refuses files of the server that are larger than allowed or too complex', async () => {
    const answer = (composeYaml: string) =>
      ssh['exec'].mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' }).mockResolvedValueOnce({
        code: 0,
        stdout: `@@compose\n${Buffer.from(composeYaml).toString('base64')}\n@@env\n\n`,
        stderr: '',
      });

    answer('#'.repeat(128 * 1024 + 1));
    await expect(service.getLimits('sub-1', 'item-1', 'demo', { userId: 'user-1' })).rejects.toMatchObject({
      status: 400,
      response: { code: 'CONTAINER_COMPOSE_TOO_LARGE' },
    });
    // Never more than one byte beyond the limit travels.
    expect(commands()[1]).toContain(`head -c 131073 '/srv/demo/compose.yaml' | base64 -w0`);

    answer(`a: ${'!x '.repeat(40_000)}`);
    await expect(service.getLimits('sub-1', 'item-1', 'demo', { userId: 'user-1' })).rejects.toMatchObject({
      status: 400,
      response: { code: 'CONTAINER_COMPOSE_TOO_COMPLEX' },
    });
  });
});
