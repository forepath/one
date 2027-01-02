import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { createProjectServices } from '../../testing/project-services.testing';

describe('ContainerProjectsService', () => {
  const { projects, ssh, access, composeProjects, state, reset } = createProjectServices();

  beforeEach(reset);

  const lsDemo = JSON.stringify([{ Name: 'demo', Status: 'running(2)', ConfigFiles: '/srv/demo/compose.yaml' }]);
  const commands = () => ssh.exec.mock.calls.map((call) => call[4] as string);

  it('creates new projects under /opt/compose and stores the files', async () => {
    ssh.exec
      .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    const result = await projects.create(
      'sub-1',
      'item-1',
      { name: 'shop', composeYaml: 'services: {}', env: 'A=1', pull: true },
      { userId: 'user-1' },
    );

    expect(composeProjects.claim.mock.invocationCallOrder[0]).toBeLessThan(ssh.exec.mock.invocationCallOrder[2]);
    expect(commands()[2]).toContain(`-f '/opt/compose/shop/compose.yaml' up -d`);
    // File contents travel on stdin only.
    expect(commands()[2]).not.toContain(Buffer.from('services: {}').toString('base64'));
    expect(ssh.exec.mock.calls[2][5]).toEqual(
      expect.objectContaining({
        input: `${Buffer.from('services: {}').toString('base64')}\n${Buffer.from('A=1').toString('base64')}\n`,
      }),
    );
    expect(ssh.exec.mock.calls[0][5]).not.toHaveProperty('input');
    expect(composeProjects.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'shop', directory: '/opt/compose/shop', managed: true, envFile: 'A=1' }),
    );
    expect(access.recordAction).toHaveBeenCalledWith(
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
    ssh.exec.mockResolvedValue({ code: 0, stdout: lsDemo, stderr: '' });

    await expect(
      projects.create('sub-1', 'item-1', { name: 'demo', composeYaml: 'x' }, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      projects.create('sub-1', 'item-1', { name: '../etc', composeYaml: 'x' }, { userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports invalid compose files as 400 and stores nothing', async () => {
    ssh.exec
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 3, stdout: '', stderr: 'services.web Additional property imge is not allowed' });

    await expect(
      projects.update('sub-1', 'item-1', 'demo', { composeYaml: 'services: {}' }, { userId: 'user-1' }),
    ).rejects.toThrow('imge is not allowed');
    expect(composeProjects.upsert).not.toHaveBeenCalled();
    expect(access.recordAction).not.toHaveBeenCalled();
  });

  it('redeploys with force recreate and the chosen options', async () => {
    ssh.exec
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    await projects.redeploy('sub-1', 'item-1', 'demo', { pull: true, renewVolumes: true }, { userId: 'user-1' });

    expect(commands()[1]).toContain('pull --quiet');
    expect(commands()[1]).toContain('up -d --remove-orphans --force-recreate --renew-anon-volumes');
    expect(composeProjects.markDeployed).toHaveBeenCalledWith('item-1', 'demo', expect.any(Date));
  });

  it('writes limits into the compose file, keeping comments and .env, and applies it', async () => {
    const yaml = '# shop\nservices:\n  web:\n    image: nginx # pinned later\n';
    const read = {
      code: 0,
      stdout: `@@compose\n${Buffer.from(yaml).toString('base64')}\n@@env\n${Buffer.from('A=1').toString('base64')}\n`,
      stderr: '',
    };

    ssh.exec
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce(read)
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    await projects.updateLimits(
      'sub-1',
      'item-1',
      'demo',
      { services: { web: { cpus: 0.5, memoryBytes: 268435456, pids: 200 } } } as never,
      { userId: 'user-1' },
    );

    const saved = composeProjects.upsert.mock.calls[0][0];

    expect(saved.composeYaml).toContain('# shop');
    expect(saved.composeYaml).toContain('# pinned later');
    expect(saved.composeYaml).toMatch(/limits:\s+cpus: ['"]0\.5['"]\s+memory: 256M\s+pids: 200/);
    expect(saved.envFile).toBe('A=1');
  });

  it('removes with volumes only when asked and keeps foreign directories', async () => {
    ssh.exec
      .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

    await projects.remove('sub-1', 'item-1', 'demo', { volumes: true }, { userId: 'user-1' });

    expect(commands()[1]).toContain('down --remove-orphans --volumes');
    expect(commands()[1]).not.toContain('rm -rf');
    expect(composeProjects.delete).toHaveBeenCalledWith('item-1', 'demo');
  });

  it('deletes only the folder it created', async () => {
    const ls = (directory: string) => ({
      code: 0,
      stdout: JSON.stringify([{ Name: 'shop', Status: 'x', ConfigFiles: `${directory}/compose.yaml` }]),
      stderr: '',
    });

    composeProjects.findByItemAndName.mockResolvedValue({ name: 'shop', managed: true, ownerModule: null });

    for (const [directory, expected] of [
      ['/opt/compose/shared', false],
      ['/opt/compose/shop', true],
    ] as const) {
      ssh.exec
        .mockReset()
        .mockResolvedValueOnce(ls(directory))
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });
      await projects.remove('sub-1', 'item-1', 'shop', {}, { userId: 'user-1' });
      expect(commands()[1].includes('rm -rf')).toBe(expected);
    }
  });

  it('looks at the folder again when the record is of a project that was only edited here', async () => {
    const none = { code: 0, stdout: '[]', stderr: '' };
    const create = () =>
      projects.create('sub-1', 'item-1', { name: 'shop', composeYaml: 'services: {}' }, { userId: 'user-1' });

    composeProjects.findByItemAndName.mockResolvedValue({ name: 'shop', managed: false, ownerModule: null });
    ssh.exec.mockResolvedValueOnce(none).mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'is not empty' });
    await expect(create()).rejects.toThrow('is not empty');
    expect(commands()).toHaveLength(2);
    expect(composeProjects.delete).not.toHaveBeenCalled();

    ssh.exec.mockReset().mockResolvedValueOnce(none).mockResolvedValue({ code: 0, stdout: '', stderr: '' });
    await create();
    expect(composeProjects.delete).toHaveBeenCalledWith('item-1', 'shop');
    expect(composeProjects.claim).toHaveBeenCalledWith(expect.objectContaining({ managed: true }));
  });

  it('forgets a project that was removed on the server', async () => {
    const remove = () => projects.remove('sub-1', 'item-1', 'shop', {}, { userId: 'user-1' });
    const none = { code: 0, stdout: '[]', stderr: '' };

    ssh.exec.mockResolvedValue(none);
    await expect(remove()).rejects.toBeInstanceOf(NotFoundException);

    composeProjects.findByItemAndName.mockResolvedValue({ name: 'shop', managed: false, composeYaml: 'a: 1' });
    ssh.exec.mockClear();
    await remove();
    expect(commands()).toHaveLength(1);
    expect(composeProjects.delete).toHaveBeenCalledTimes(1);

    // Its own files go as well, unless somebody changed them.
    composeProjects.findByItemAndName.mockResolvedValue({ name: 'shop', managed: true, composeYaml: 'a: 1' });
    ssh.exec.mockClear();
    await remove();
    expect(commands()[1]).toMatch(/cmp -s - '\/opt\/compose\/shop\/compose.yaml' \|\| exit 0; rm -f/);

    // Not when an add-on still has it, nor when it is there but cannot be used.
    composeProjects.delete.mockClear();
    composeProjects.findByItemAndName.mockResolvedValue({
      name: 'shop',
      ownerModule: 'application-store',
      ownerRef: 'inst-1',
    });
    await expect(remove()).rejects.toBeInstanceOf(ConflictException);
    composeProjects.findByItemAndName.mockResolvedValue({ name: 'shop', managed: true, composeYaml: 'a: 1' });
    ssh.exec.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify([{ Name: 'shop', ConfigFiles: '/srv/my shop/compose.yaml' }]),
      stderr: '',
    });
    await expect(remove()).rejects.toBeInstanceOf(NotFoundException);
    expect(composeProjects.delete).not.toHaveBeenCalled();
  });

  describe('ownership', () => {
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
      ssh.exec.mockResolvedValue({ code: 0, stdout: lsShop, stderr: '' });
      composeProjects.findByItemAndName.mockResolvedValue(storedOwned);

      for (const call of [
        () => projects.update('sub-1', 'item-1', 'as-shop', { composeYaml: 'services: {}' }, { userId: 'user-1' }),
        () => projects.redeploy('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' }),
        () => projects.remove('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'CONTAINER_MANAGER_OWNED_BY_MODULE' }),
        });
      }

      // Only the project lookups ran; nothing was deployed or removed.
      expect(commands().every((command) => command.startsWith('docker compose ls'))).toBe(true);
    });

    it('rejects user composes that set the reserved owner labels', async () => {
      await expect(
        projects.create(
          'sub-1',
          'item-1',
          { name: 'fake', composeYaml: 'services:\n  a:\n    labels:\n      io.decabill.owner: application-store' },
          { userId: 'user-1' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(ssh.exec).not.toHaveBeenCalled();
    });

    it('refuses user composes that declare or join a network of an application in a swarm', async () => {
      for (const network of [
        'x: { external: true, name: decabill-swarm-web-1 }',
        'x: { external: true, name: "${N}" }',
        'decabill-swarm-web-1: { external: true }',
        'x: { driver: overlay, name: decabill-swarm-web-1 }',
      ]) {
        ssh.exec.mockResolvedValue({ code: 0, stdout: '[]', stderr: '' });

        await expect(
          projects.create(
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

      expect(composeProjects.upsert).not.toHaveBeenCalled();
    });

    it('stores the informational origin of prefilled projects without making them owned', async () => {
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await projects.create(
        'sub-1',
        'item-1',
        { name: 'kuma', composeYaml: 'services: {}', origin: 'application-store:uptime-kuma@1.0.0' },
        { userId: 'user-1' },
      );

      expect(composeProjects.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ origin: 'application-store:uptime-kuma@1.0.0', ownerModule: null, ownerRef: null }),
      );
    });

    describe('left over from an installation that does not exist any more', () => {
      const refused = { code: 42, stdout: '', stderr: 'owned:application-store\n' };
      const done = { code: 0, stdout: '', stderr: '' };
      const found = { code: 0, stdout: lsShop, stderr: '' };

      beforeEach(() => {
        state.owners = 'application-store/gone\n';
      });

      it('is removed on request, for exactly the owners that were looked up; its files stay with its data', async () => {
        for (const volumes of [false, true]) {
          ssh.exec.mockReset().mockResolvedValueOnce(found).mockResolvedValueOnce(refused).mockResolvedValueOnce(done);

          await projects.remove('sub-1', 'item-1', 'as-shop', { volumes }, { userId: 'user-1' });

          expect(commands()[1]).toContain('exit 42');
          expect(commands()[2]).toContain(`grep -cxF -e 'application-store/gone' ||`);
          expect(commands()[2].includes('--volumes')).toBe(volumes);
          expect(commands()[2].includes('rm -rf')).toBe(volumes);
          expect(composeProjects.delete).toHaveBeenCalledWith('item-1', 'as-shop');
        }

        // With a record of the former installation as well.
        composeProjects.findByItemAndName.mockResolvedValue({ ...storedOwned, ownerRef: 'gone' });
        ssh.exec.mockReset().mockResolvedValueOnce(found).mockResolvedValueOnce(refused).mockResolvedValueOnce(done);
        await expect(projects.remove('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' })).resolves.toBeDefined();
      });

      it('is not, as long as somebody knows one of its owners or a container says nothing', async () => {
        for (const text of ['application-store/inst-1\napplication-store/gone\n', '/\napplication-store/gone\n', '']) {
          state.owners = text;
          ssh.exec.mockReset().mockResolvedValueOnce(found).mockResolvedValueOnce(refused);

          await expect(projects.remove('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' })).rejects.toMatchObject({
            response: expect.objectContaining({ code: 'CONTAINER_MANAGER_OWNED_BY_MODULE' }),
          });
          expect(commands()).toHaveLength(2);
        }

        expect(composeProjects.delete).not.toHaveBeenCalled();
      });

      it('may not be changed otherwise', async () => {
        ssh.exec.mockResolvedValueOnce(found).mockResolvedValueOnce(refused);

        await expect(projects.redeploy('sub-1', 'item-1', 'as-shop', {}, { userId: 'user-1' })).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'CONTAINER_MANAGER_OWNED_BY_MODULE' }),
        });
      });
    });

    it('returns the owner and origin with the files', async () => {
      composeProjects.findByItemAndName.mockResolvedValue(storedOwned);
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '@@compose\n\n@@env\n\n', stderr: '' });

      const files = await projects.getFiles('sub-1', 'item-1', 'as-shop', { userId: 'user-1' });

      expect(files.owner).toEqual({ module: 'application-store', label: 'Application Store' });
      expect(files.origin).toBeNull();
    });
  });

  it('refuses files of the server that are larger than allowed or too complex', async () => {
    const answer = (composeYaml: string) =>
      ssh.exec.mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' }).mockResolvedValueOnce({
        code: 0,
        stdout: `@@compose\n${Buffer.from(composeYaml).toString('base64')}\n@@env\n\n`,
        stderr: '',
      });

    answer('#'.repeat(128 * 1024 + 1));
    await expect(projects.getLimits('sub-1', 'item-1', 'demo', { userId: 'user-1' })).rejects.toMatchObject({
      status: 400,
      response: { code: 'CONTAINER_COMPOSE_TOO_LARGE' },
    });
    // Never more than one byte beyond the limit travels.
    expect(commands()[1]).toContain(`head -c 131073 '/srv/demo/compose.yaml' | base64 -w0`);

    answer(`a: ${'!x '.repeat(40_000)}`);
    await expect(projects.getLimits('sub-1', 'item-1', 'demo', { userId: 'user-1' })).rejects.toMatchObject({
      status: 400,
      response: { code: 'CONTAINER_COMPOSE_TOO_COMPLEX' },
    });
  });
});
