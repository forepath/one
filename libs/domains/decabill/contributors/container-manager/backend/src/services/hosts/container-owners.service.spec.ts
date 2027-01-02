import { createHostServices } from '../../testing/host-services.testing';

describe('ContainerOwnersService', () => {
  const { resources, ssh, projectOwners, reset } = createHostServices();

  beforeEach(reset);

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

    ssh.exec.mockResolvedValue({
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
      (await resources.listResources('sub-1', 'item-1', { userId: 'user-1' })).composeProjects
        .filter(({ owner }) => owner?.leftOver)
        .map(({ name }) => name);

    // No add-on said how to ask it.
    await expect(leftOver()).resolves.toEqual([]);

    const lookup = jest.fn(async (_item: string, _project: string, refs: readonly string[]) => refs.includes('here'));

    projectOwners.push({ registration: { key: 'application-store' }, value: { ownsProject: lookup } });
    await expect(leftOver()).resolves.toEqual(['as-gone']);
    expect(lookup).toHaveBeenCalledWith('item-1', 'as-gone', ['gone']);

    // In doubt it belongs to somebody.
    lookup.mockRejectedValue(new Error('no database'));
    await expect(leftOver()).resolves.toEqual([]);
  });
});
