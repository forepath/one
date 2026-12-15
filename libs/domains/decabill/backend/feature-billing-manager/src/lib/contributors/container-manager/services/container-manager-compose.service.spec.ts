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
    };
    projects = {
      findByItemAndName: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue(undefined),
      markDeployed: jest.fn(),
      delete: jest.fn(),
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
});
