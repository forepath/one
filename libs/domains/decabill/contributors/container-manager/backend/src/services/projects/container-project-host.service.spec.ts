import { NotFoundException } from '@nestjs/common';

import { createProjectServices } from '../../testing/project-services.testing';

describe('ContainerProjectHostService', () => {
  const { projects, ssh, reset } = createProjectServices();

  beforeEach(reset);

  const lsDemo = JSON.stringify([{ Name: 'demo', Status: 'running(2)', ConfigFiles: '/srv/demo/compose.yaml' }]);
  const commands = () => ssh.exec.mock.calls.map((call) => call[4] as string);

  it('answers 404 for unknown projects and reads files of known ones', async () => {
    ssh.exec.mockResolvedValueOnce({ code: 0, stdout: '[]', stderr: '' });
    await expect(projects.getFiles('sub-1', 'item-1', 'nope', { userId: 'user-1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    ssh.exec.mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' }).mockResolvedValueOnce({
      code: 0,
      stdout: `@@compose\n${Buffer.from('services: {}').toString('base64')}\n@@env\n\n`,
      stderr: '',
    });

    await expect(projects.getFiles('sub-1', 'item-1', 'demo', { userId: 'user-1' })).resolves.toEqual(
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
    it('maps a host-side owner label refusal to the owned error', async () => {
      ssh.exec
        .mockResolvedValueOnce({ code: 0, stdout: lsDemo, stderr: '' })
        .mockResolvedValueOnce({ code: 42, stdout: '', stderr: 'owned:application-store\n' });

      await expect(projects.redeploy('sub-1', 'item-1', 'demo', {}, { userId: 'user-1' })).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'CONTAINER_MANAGER_OWNED_BY_MODULE',
          owner: { module: 'application-store', label: 'Application Store' },
        }),
      });
      expect(commands()[1]).toContain('io.decabill.owner');
    });
  });
});
