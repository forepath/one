import { buildComposeProjects } from './docker-projects.utils';

describe('docker-projects.utils', () => {
  it('collects everything that belongs to a project', () => {
    const owner = { module: 'application-store', label: 'Applications' };
    const container = (id: string, composeService: string, state: string) => ({
      id,
      composeProject: 'shop',
      composeService,
      state,
      owner: null,
    });

    expect(
      buildComposeProjects(
        [container('1', 'web', 'running'), container('2', 'db', 'exited'), { id: '3', composeProject: null }] as never,
        [
          { name: 'shop_data', composeProject: 'shop', owner },
          { name: 'orphan', composeProject: null },
        ] as never,
        [{ id: 'n1', composeProject: 'left', owner: null }] as never,
        [
          {
            Id: '1',
            Config: {
              Labels: {
                'com.docker.compose.project.working_dir': '/srv/shop',
                'com.docker.compose.project.config_files': '/srv/shop/a.yaml,/srv/shop/b.yaml',
              },
            },
          },
        ],
      ),
    ).toEqual([
      expect.objectContaining({ name: 'left', networkIds: ['n1'], containerIds: [] }),
      {
        name: 'shop',
        workingDir: '/srv/shop',
        configFiles: ['/srv/shop/a.yaml', '/srv/shop/b.yaml'],
        services: ['db', 'web'],
        containerIds: ['1', '2'],
        runningCount: 1,
        volumeNames: ['shop_data'],
        networkIds: [],
        owner,
      },
    ]);
  });
});
