import { createHostServices } from '../../testing/host-services.testing';

describe('ContainerResourcesService', () => {
  const { resources, ssh, publisher, reset } = createHostServices();

  beforeEach(reset);

  it('lists every Docker resource in one SSH command', async () => {
    ssh.exec.mockResolvedValue({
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

    const result = await resources.listResources('sub-1', 'item-1', { userId: 'user-1' });

    expect(ssh.exec).toHaveBeenCalledTimes(1);
    expect(result.containers[0]).toEqual(expect.objectContaining({ name: 'shop-web', composeProject: 'shop' }));
    expect(result.composeProjects).toEqual([expect.objectContaining({ name: 'shop', runningCount: 1 })]);
    expect(result.images[0]?.containerIds).toEqual(['a'.repeat(64)]);
  });

  it('reports a host without Docker with its own code', async () => {
    ssh.exec.mockResolvedValue({ code: 127, stdout: '@@ps\n', stderr: 'sh: 1: docker: not found' });

    await expect(resources.listResources('sub-1', 'item-1', { userId: 'user-1' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DOCKER_NOT_INSTALLED', installing: false }),
    });
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('reports a stopped Docker daemon instead of an empty host', async () => {
    ssh.exec.mockResolvedValue({ code: 125, stdout: '', stderr: 'docker: daemon not reachable' });

    await expect(resources.listResources('sub-1', 'item-1', { userId: 'user-1' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'DOCKER_NOT_RUNNING' }),
    });
  });
});
