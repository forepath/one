import { BadRequestException, ConflictException } from '@nestjs/common';

import { createProjectServices } from '../../testing/project-services.testing';

describe('ContainerOwnedProjectsService', () => {
  const { ownedProjects, ssh, composeProjects, state, reset } = createProjectServices();

  beforeEach(reset);

  const lsDemo = JSON.stringify([{ Name: 'demo', Status: 'running(2)', ConfigFiles: '/srv/demo/compose.yaml' }]);
  const commands = () => ssh.exec.mock.calls.map((call) => call[4] as string);

  describe('ownership', () => {
    const owner = { module: 'application-store', ref: 'inst-1' };
    const ownedTarget = { subscriptionId: 'sub-1', itemId: 'item-1', item: { id: 'item-1' }, ownerUserId: 'user-1' };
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

    it('deploys owned projects with the owner allowed through the host guard', async () => {
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await ownedProjects.deployOwned(ownedTarget as never, owner, {
        name: 'as-shop',
        composeYaml: 'services:\n  a:\n    labels:\n      io.decabill.owner: application-store',
        env: 'A=1',
      });

      expect(commands()[2]).toContain(`grep -cxF -e 'application-store/inst-1' ||`);
      expect(composeProjects.upsert).toHaveBeenCalledWith(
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
        ownedProjects.deployOwned(ownedTarget as never, owner, {
          name: 'as-shop',
          composeYaml: 'services: {}',
          env: '',
        });

      // Nothing on the host afterwards: nothing is remembered.
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'no image' })
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await expect(deploy()).rejects.toBeInstanceOf(ConflictException);
      expect(composeProjects.claim).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'as-shop', ownerRef: 'inst-1' }),
      );
      expect(composeProjects.upsert).not.toHaveBeenCalled();
      expect(composeProjects.delete).toHaveBeenCalledWith('item-1', 'as-shop');

      // A container that was created but did not start.
      composeProjects.delete.mockClear();
      ssh.exec
        .mockReset()
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
        .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'network not found' })
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' });

      await expect(deploy()).rejects.toBeInstanceOf(ConflictException);
      expect(composeProjects.delete).not.toHaveBeenCalled();

      // The next attempt finds its own project.
      composeProjects.findByItemAndName.mockResolvedValue({ ...storedOwned, lastDeployedAt: null });
      ssh.exec
        .mockReset()
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await expect(deploy()).resolves.toBeDefined();
    });

    it('refuses owned deployments over projects of others and invalid owners', async () => {
      ssh.exec.mockResolvedValue({ code: 0, stdout: lsDemo, stderr: '' });

      await expect(
        ownedProjects.deployOwned(ownedTarget as never, owner, { name: 'demo', composeYaml: 'services: {}', env: '' }),
      ).rejects.toBeInstanceOf(ConflictException);

      composeProjects.findByItemAndName.mockResolvedValue({ ...storedOwned, ownerRef: 'inst-2' });
      ssh.exec.mockResolvedValue({ code: 0, stdout: lsShop, stderr: '' });

      await expect(
        ownedProjects.deployOwned(ownedTarget as never, owner, {
          name: 'as-shop',
          composeYaml: 'services: {}',
          env: '',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      for (const bad of [
        { module: 'container-manager', ref: 'x' },
        { module: 'Bad Module', ref: 'x' },
        { module: 'application-store', ref: '../x' },
      ]) {
        await expect(
          ownedProjects.deployOwned(ownedTarget as never, bad, {
            name: 'as-shop',
            composeYaml: 'services: {}',
            env: '',
          }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });

    it('removes owned projects and only drops the row when the host has none', async () => {
      composeProjects.findByItemAndName.mockResolvedValue(storedOwned);
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await ownedProjects.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

      expect(commands()[1]).toContain('down --remove-orphans --volumes');
      expect(commands()[1]).toContain(`rm -rf -- '/opt/compose/as-shop'`);
      expect(composeProjects.delete).toHaveBeenCalledWith('item-1', 'as-shop');

      ssh.exec.mockReset().mockResolvedValue({ code: 0, stdout: '[]', stderr: '' });
      composeProjects.delete.mockClear();

      await ownedProjects.removeOwned(ownedTarget as never, owner, 'as-shop', {});

      expect(commands()).toHaveLength(1);
      expect(composeProjects.delete).toHaveBeenCalledWith('item-1', 'as-shop');
    });

    it('takes nothing over that is on the host without a record', async () => {
      const foreign = 'A compose project named as-shop already exists on this host';
      const input = {
        name: 'as-shop',
        composeYaml: 'services: {}\nvolumes:\n  data: {}\n  own: { name: mine }\n  other: { external: true }\n',
        env: '',
      };

      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 48, stdout: '', stderr: foreign });

      await expect(ownedProjects.deployOwned(ownedTarget as never, owner, input)).rejects.toThrow(foreign);

      // The project, its volumes and its folder are looked at before anything is written.
      expect(commands()).toHaveLength(2);
      expect(commands()[1]).toContain(`'application-store/inst-1'`);
      expect(commands()[1]).toContain(`docker volume inspect 'as-shop_data'`);
      expect(commands()[1]).toContain(`docker volume inspect 'mine'`);
      expect(commands()[1]).not.toMatch(/inspect '(as-shop_)?other'/);
      expect(commands()[1]).toContain(`'/opt/compose/as-shop'`);
      expect(composeProjects.claim).not.toHaveBeenCalled();
      expect(composeProjects.upsert).not.toHaveBeenCalled();
      expect(composeProjects.delete).not.toHaveBeenCalled();
    });

    describe('left over from an installation that does not exist any more', () => {
      const done = { code: 0, stdout: '', stderr: '' };
      const found = { code: 0, stdout: lsShop, stderr: '' };
      const input = { name: 'as-shop', composeYaml: 'services: {}', env: '' };

      beforeEach(() => {
        state.owners = 'application-store/gone\n';
      });

      it('is not removed by a later installation of the same name', async () => {
        ssh.exec.mockResolvedValueOnce(found).mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:all\n' });

        await ownedProjects.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

        expect(commands()[1]).toContain(`grep -cxF -e 'application-store/inst-1' ||`);
        expect(commands()[1]).not.toContain('gone');
      });

      it('blocks its name with a reason, and is replaced only when the add-on asks for it', async () => {
        ssh.exec.mockResolvedValue(found);
        await expect(ownedProjects.deployOwned(ownedTarget as never, owner, input)).rejects.toThrow(/left over from/);
        expect(composeProjects.claim).not.toHaveBeenCalled();

        ssh.exec.mockReset().mockResolvedValueOnce(found).mockResolvedValue(done);
        await ownedProjects.deployOwned(ownedTarget as never, owner, { ...input, replaceLeftOver: true });

        const [, claim, deploy] = commands();
        const guard = `-e 'application-store/inst-1' -e 'application-store/gone' ||`;

        expect(claim).toContain(guard);
        expect(deploy).toContain(guard);
        expect(deploy).toContain(`docker compose -p 'as-shop' down --remove-orphans </dev/null`);
        expect(composeProjects.upsert).toHaveBeenCalledWith(expect.objectContaining({ ownerRef: 'inst-1' }));

        // Somebody knows it: never, whatever is asked for.
        state.owners = 'application-store/inst-2\n';
        ssh.exec
          .mockReset()
          .mockResolvedValueOnce(found)
          .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'taken' });
        await expect(
          ownedProjects.deployOwned(ownedTarget as never, owner, { ...input, replaceLeftOver: true }),
        ).rejects.toThrow('taken');
        expect(commands()[1]).not.toContain('inst-2');
      });
    });

    it('says when only some containers are in the way', async () => {
      composeProjects.findByItemAndName.mockResolvedValue(storedOwned);

      for (const call of [
        () =>
          ownedProjects.deployOwned(ownedTarget as never, owner, {
            name: 'as-shop',
            composeYaml: 'services: {}',
            env: '',
          }),
      ]) {
        ssh.exec
          .mockReset()
          .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
          .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:some\n' });
        await expect(call()).rejects.toThrow(/remove them on the server first/);
      }
    });

    it('leaves the one a name got first alone when two ask at the same time', async () => {
      composeProjects.claim.mockResolvedValue(false);
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await expect(
        ownedProjects.deployOwned(ownedTarget as never, owner, {
          name: 'as-shop',
          composeYaml: 'services: {}',
          env: '',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(commands()).toHaveLength(2);
      expect(composeProjects.delete).not.toHaveBeenCalled();
      expect(composeProjects.upsert).not.toHaveBeenCalled();
    });

    it('removes a project only when every container of it belongs to the owner', async () => {
      const remove = () => ownedProjects.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

      // Never recorded, and everything there is somebody else's: the application is forgotten, nothing else happens.
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:all\n' });

      await expect(remove()).resolves.toBeDefined();

      const [, script] = commands();

      // The check comes before everything that changes something, and a project without containers is not its own.
      expect(script.indexOf('exit 48')).toBeGreaterThan(-1);
      expect(script.indexOf('exit 48')).toBeLessThan(script.indexOf('down'));
      expect(script.indexOf('exit 48')).toBeLessThan(script.indexOf('rm -rf'));
      expect(script).toContain('[ "$__a" -eq 0 ]');
      expect(composeProjects.delete).not.toHaveBeenCalled();

      // Containers of both: neither removed nor forgotten.
      composeProjects.findByItemAndName.mockResolvedValue(storedOwned);
      ssh.exec
        .mockReset()
        .mockResolvedValueOnce({ code: 0, stdout: lsShop, stderr: '' })
        .mockResolvedValueOnce({ code: 48, stdout: '', stderr: 'foreign:some\n' });

      await expect(remove()).rejects.toThrow(/do not belong to it/);
      expect(composeProjects.delete).not.toHaveBeenCalled();

      // Somebody else's record.
      composeProjects.findByItemAndName.mockResolvedValue({ ...storedOwned, ownerRef: 'inst-2' });
      ssh.exec.mockReset();

      await expect(remove()).rejects.toBeInstanceOf(ConflictException);
      expect(ssh.exec).not.toHaveBeenCalled();
    });

    it('keeps the folder of a project that is not where add-ons put theirs', async () => {
      composeProjects.findByItemAndName.mockResolvedValue(storedOwned);
      ssh.exec
        .mockResolvedValueOnce({
          code: 0,
          stdout: JSON.stringify([{ Name: 'as-shop', Status: 'x', ConfigFiles: '/srv/mine/compose.yaml' }]),
          stderr: '',
        })
        .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' });

      await ownedProjects.removeOwned(ownedTarget as never, owner, 'as-shop', { volumes: true });

      expect(commands()[1]).not.toContain('rm -rf');
    });
  });
});
