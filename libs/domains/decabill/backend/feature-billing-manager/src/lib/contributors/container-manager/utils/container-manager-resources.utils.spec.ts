import {
  buildResourcesResponse,
  CONTAINER_MANAGER_RESOURCES_COMMAND,
  parseByteSize,
  splitResourceSections,
} from './container-manager-resources.utils';

const WEB = 'a'.repeat(64);
const CACHE = 'c'.repeat(64);
const NGINX = `sha256:${'1'.repeat(64)}`;
const REDIS = `sha256:${'2'.repeat(64)}`;
const NET = 'f'.repeat(64);

function output(): string {
  return [
    '@@ps',
    JSON.stringify({ Names: 'shop-web-1', Status: 'Up 2 hours', State: 'running' }),
    JSON.stringify({ Names: 'shop-cache-1', Status: 'Exited (0) 1 hour ago', State: 'exited' }),
    '@@inspect',
    JSON.stringify([
      {
        Id: WEB,
        Name: '/shop-web-1',
        Image: NGINX,
        Created: '2026-12-14T09:00:00Z',
        RestartCount: 2,
        State: { Status: 'running', StartedAt: '2026-12-14T10:00:00Z', Health: { Status: 'healthy' } },
        Config: {
          Image: 'nginx:1.27',
          Labels: {
            'com.docker.compose.project': 'shop',
            'com.docker.compose.service': 'web',
            'com.docker.compose.project.working_dir': '/srv/shop',
            'com.docker.compose.project.config_files': '/srv/shop/compose.yaml',
          },
        },
        NetworkSettings: {
          Networks: { shop_default: {} },
          Ports: { '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }], '443/tcp': null },
        },
        Mounts: [
          {
            Type: 'volume',
            Name: 'shop_data',
            Source: '/var/lib/docker/volumes/shop_data/_data',
            Destination: '/data',
            RW: true,
          },
        ],
      },
      {
        Id: CACHE,
        Name: '/shop-cache-1',
        Image: REDIS,
        State: { Status: 'exited' },
        Config: {
          Image: 'redis',
          Labels: { 'com.docker.compose.project': 'shop', 'com.docker.compose.service': 'cache' },
        },
        NetworkSettings: { Networks: { shop_default: {} }, Ports: {} },
        Mounts: [],
      },
    ]),
    '@@stats',
    JSON.stringify({
      Name: 'shop-web-1',
      CPUPerc: '1.50%',
      MemUsage: '20MiB / 1GiB',
      MemPerc: '1.95%',
      NetIO: '1kB / 2kB',
      BlockIO: '0B / 4kB',
    }),
    '@@images',
    JSON.stringify({
      ID: NGINX,
      Repository: 'nginx',
      Tag: '1.27',
      Size: '188MB',
      CreatedAt: '2026-11-01 10:00:00 +0000 UTC',
    }),
    JSON.stringify({ ID: NGINX, Repository: 'nginx', Tag: 'latest', Size: '188MB' }),
    JSON.stringify({ ID: REDIS, Repository: 'redis', Tag: 'latest', Size: '117MB' }),
    JSON.stringify({ ID: `sha256:${'3'.repeat(64)}`, Repository: '<none>', Tag: '<none>', Size: '5MB' }),
    '@@volumes',
    JSON.stringify([
      {
        Name: 'shop_data',
        Driver: 'local',
        Mountpoint: '/var/lib/docker/volumes/shop_data/_data',
        Labels: { 'com.docker.compose.project': 'shop' },
      },
      { Name: 'orphan', Driver: 'local', Labels: null },
    ]),
    '@@networks',
    JSON.stringify([
      {
        Id: NET,
        Name: 'shop_default',
        Driver: 'bridge',
        Scope: 'local',
        IPAM: { Config: [{ Subnet: '172.20.0.0/16', Gateway: '172.20.0.1' }] },
        Labels: { 'com.docker.compose.project': 'shop' },
        Containers: { [WEB]: {}, [CACHE]: {}, unknown: {} },
      },
      { Id: 'e'.repeat(64), Name: 'bridge', Driver: 'bridge', Scope: 'local', Containers: {} },
    ]),
  ].join('\n');
}

describe('container manager resources', () => {
  const result = buildResourcesResponse(output(), '2026-12-14T12:00:00.000Z');

  it('maps containers with relations and live usage', () => {
    const web = result.containers.find((container) => container.name === 'shop-web-1');

    expect(web).toEqual(
      expect.objectContaining({
        imageId: NGINX,
        status: 'Up 2 hours',
        health: 'healthy',
        restartCount: 2,
        composeProject: 'shop',
        composeService: 'web',
        networks: ['shop_default'],
        ports: [
          { privatePort: 80, publicPort: 8080, type: 'tcp', ip: '0.0.0.0' },
          { privatePort: 443, publicPort: null, type: 'tcp', ip: null },
        ],
      }),
    );
    expect(web?.stats?.cpuPercent).toBe(1.5);
    expect(web?.stats?.memoryUsageBytes).toBe(20 * 1024 ** 2);
    expect(result.containers.find((container) => container.name === 'shop-cache-1')?.stats).toBeNull();
  });

  it('aggregates compose projects from labels', () => {
    expect(result.composeProjects).toEqual([
      {
        name: 'shop',
        workingDir: '/srv/shop',
        configFiles: ['/srv/shop/compose.yaml'],
        services: ['cache', 'web'],
        containerIds: [WEB, CACHE],
        runningCount: 1,
        volumeNames: ['shop_data'],
        networkIds: [NET],
        owner: null,
      },
    ]);
  });

  it('marks containers, volumes, networks and their project owned by an add-on label', () => {
    const owned = buildResourcesResponse(
      output().replace(
        /"com\.docker\.compose\.project":"shop"/g,
        '"com.docker.compose.project":"shop","io.decabill.owner":"application-store"',
      ),
      '2026-12-14T12:00:00.000Z',
      (module) => (module === 'application-store' ? 'Application Store' : module),
    );
    const expected = { module: 'application-store', label: 'Application Store' };

    expect(owned.composeProjects[0]?.owner).toEqual(expected);
    expect(owned.volumes.find((volume) => volume.name === 'shop_data')?.owner).toEqual(expected);
    expect(owned.networks.find((network) => network.id === NET)?.owner).toEqual(expected);
    expect(owned.networks.find((network) => network.name === 'bridge')?.owner).toBeNull();
  });

  it('ignores malformed owner labels', () => {
    const owned = buildResourcesResponse(
      output().replace(
        /"com\.docker\.compose\.project":"shop"/g,
        '"com.docker.compose.project":"shop","io.decabill.owner":"$(reboot)"',
      ),
      '2026-12-14T12:00:00.000Z',
    );

    expect(owned.composeProjects[0]?.owner).toBeNull();
  });

  it('merges image tags, keeps dangling images and links containers', () => {
    const nginx = result.images.find((image) => image.id === NGINX);

    expect(nginx?.tags).toEqual(['nginx:1.27', 'nginx:latest']);
    expect(nginx?.sizeBytes).toBe(188_000_000);
    expect(nginx?.containerIds).toEqual([WEB]);
    expect(result.images.some((image) => image.tags.length === 0)).toBe(true);
  });

  it('links volumes and networks to known containers only', () => {
    expect(result.volumes.find((volume) => volume.name === 'shop_data')?.containerIds).toEqual([WEB]);
    expect(result.volumes.find((volume) => volume.name === 'orphan')?.containerIds).toEqual([]);

    const network = result.networks.find((entry) => entry.name === 'shop_default');

    expect(network?.containerIds).toEqual([WEB, CACHE]);
    expect(network?.subnets).toEqual(['172.20.0.0/16']);
    expect(result.networks.find((entry) => entry.name === 'bridge')?.builtin).toBe(true);
  });

  it('tolerates empty and garbled sections', () => {
    const empty = buildResourcesResponse('@@ps\n@@inspect\n[]\n@@images\nnot json\n@@volumes\n[]', 'now');

    expect(empty).toEqual({
      host: null,
      swarm: 'none',
      composeProjects: [],
      containers: [],
      images: [],
      volumes: [],
      networks: [],
      collectedAt: 'now',
    });
    expect(splitResourceSections('@@unknown\nx\n@@ps\ny').ps).toBe('y');
  });

  it('parses Docker byte sizes', () => {
    expect(parseByteSize('1.5GiB')).toBe(1.5 * 1024 ** 3);
    expect(parseByteSize('512kB')).toBe(512_000);
    expect(parseByteSize('n/a')).toBeNull();
  });

  it('checks the docker binary and daemon before listing', () => {
    const daemonCheck = CONTAINER_MANAGER_RESOURCES_COMMAND.indexOf('docker info');

    expect(CONTAINER_MANAGER_RESOURCES_COMMAND.startsWith('command -v docker >/dev/null 2>&1 || exit 127; ')).toBe(
      true,
    );
    expect(daemonCheck).toBeGreaterThan(0);
    expect(daemonCheck).toBeLessThan(CONTAINER_MANAGER_RESOURCES_COMMAND.indexOf("echo '@@ps'"));
    expect(CONTAINER_MANAGER_RESOURCES_COMMAND).toContain('exit 125');
  });

  it('knows the server, the limits of its containers and what belongs to a swarm', () => {
    const container = (name: string, hostConfig: object, labels: object = {}, state = 'running') => ({
      Id: name.repeat(64).slice(0, 64),
      Name: `/${name}`,
      State: { Status: state },
      Config: { Labels: labels },
      HostConfig: hostConfig,
    });
    const task = {
      'com.docker.stack.namespace': 'shop',
      'com.docker.swarm.service.name': 'shop_web',
      'com.docker.swarm.task.name': 'shop_web.1.abc',
    };
    const listing = (marker: string) =>
      buildResourcesResponse(
        [
          '@@info',
          JSON.stringify({ NCPU: 2, MemTotal: 4000, Swarm: { LocalNodeState: 'active', NodeID: 'node1' } }),
          '@@marker',
          marker,
          '@@inspect',
          JSON.stringify([
            container('a', { NanoCpus: 500_000_000, Memory: 3000, PidsLimit: 100 }),
            container('b', { CpuQuota: 150_000, CpuPeriod: 100_000, Memory: 2000, PidsLimit: -1 }, task),
            // "No limit" after a change on the running container: everything the server has.
            container('c', { NanoCpus: 2_000_000_000, Memory: 4000 }),
            container('d', { Memory: 1000 }, {}, 'exited'),
          ]),
          '@@networks',
          JSON.stringify([
            { Id: 'n8ktp2qfbevqxyt4cy6rhkbw1', Name: 'ingress', Scope: 'swarm', Driver: 'overlay' },
            {
              Id: 'n8ktp2qfbevqxyt4cy6rhkbw2',
              Name: 'swarm-shared',
              Scope: 'swarm',
              Driver: 'overlay',
              Attachable: true,
            },
            { Id: 'n8ktp2qfbevqxyt4cy6rhkbw3', Name: 'shop_default', Scope: 'swarm', Driver: 'overlay', Labels: task },
          ]),
        ].join('\n'),
        'now',
      );
    const own = listing('0c1f7a52-0000-4000-8000-000000000000 node1');

    expect(own.containers.map((entry) => entry.limits)).toEqual([
      { cpus: 0.5, memoryBytes: 3000, pids: 100 },
      { cpus: 1.5, memoryBytes: 2000, pids: null },
      { cpus: null, memoryBytes: null, pids: null },
      { cpus: null, memoryBytes: 1000, pids: null },
    ]);
    expect(own.host).toEqual({
      cpus: 2,
      memoryBytes: 4000,
      limitedCpus: 2,
      limitedMemoryBytes: 5000,
      unlimitedCount: 1,
      memoryOvercommitted: true,
    });
    expect(own.containers[1]?.swarm).toEqual({ stack: 'shop', service: 'shop_web', task: 'shop_web.1.abc' });
    expect(own.networks.map(({ name, builtin, attachable, stack }) => [name, builtin, attachable, stack])).toEqual([
      ['ingress', true, false, null],
      ['shop_default', false, false, 'shop'],
      ['swarm-shared', true, true, null],
    ]);
    expect(own.swarm).toBe('decabill');
    expect(listing('').swarm).toBe('foreign');
    expect(listing('0c1f7a52-0000-4000-8000-000000000000 node2').swarm).toBe('foreign');
  });
});
