import { Logger } from '@nestjs/common';

import { buildSingleFileTar } from '../utils/flat-tar.utils';

import { type ContainerServices, createContainerServices } from './container-services.testing';
import { IMAGES, legacy, MICROVM, MOUNTED, mounted, PROBE, PROBE_ANSWERS, worker } from './docker-hosts.testing';
import { createDockerRecorder, type FakeHost } from './docker-recorder.testing';
import { RECORDED_COMMANDS } from './recorded-commands.testing';
import { RECORDED_CREATION } from './recorded-creation.testing';
import { RECORDED_OTHERS } from './recorded-others.testing';
import { RECORDED_PROBES } from './recorded-probes.testing';
import { RECORDED_UPDATE } from './recorded-update.testing';

let nextId = 0;

jest.mock('uuid', () => ({
  v4: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`,
}));

interface Scenario {
  host: FakeHost;
  env?: Record<string, string>;
  run: (services: ContainerServices) => unknown;
}

const collect = async (source: AsyncIterable<unknown>): Promise<unknown[]> => {
  const all: unknown[] = [];

  for await (const entry of source) all.push(entry);

  return all;
};
const SCENARIOS: Record<string, Scenario> = {
  'create: nothing given': { host: {}, run: (s) => s.createContainer({}) },
  'create: image from the environment, limits': {
    host: {},
    env: {
      AGENT_DEFAULT_IMAGE: 'default:1',
      AGENT_CONTAINER_MEMORY_BYTES: '1000',
      AGENT_CONTAINER_NANO_CPUS: '2000',
      AGENT_CONTAINER_PIDS_LIMIT: '77',
    },
    run: (s) => s.createContainer({ env: { A: '1', B: undefined } }),
  },
  'create: without protection against new privileges and without a limit': {
    host: {},
    env: { AGENT_CONTAINER_NO_NEW_PRIVILEGES: 'FALSE', AGENT_CONTAINER_PIDS_LIMIT: '0' },
    run: (s) => s.createContainer({ image: 'plain:1' }),
  },
  'create: everything, environment in a volume': {
    host: { images: IMAGES },
    run: (s) =>
      s.createContainer({
        image: 'mounted:1',
        env: { A: '1', 'BAD NAME': 'x', NUL: 'a\0b' },
        volumes: [
          { hostPath: '/opt/agents/1', containerPath: '/app' },
          { hostPath: '/opt/agents', containerPath: '/opt/workspace', readOnly: true },
        ],
        ports: [{ containerPort: 4096 }, { containerPort: 53, hostPort: 5353, hostIp: '127.0.0.1', protocol: 'udp' }],
        network: 'agents',
        capDrop: ['NET_RAW'],
        runtime: 'runsc-systrap',
        name: 'agenstra-worker-1',
        labels: { 'io.agenstra.worker': '1' },
      }),
  },
  'create: gVisor with KVM on the default network': {
    host: {},
    run: (s) => s.createContainer({ image: 'plain:1', runtime: 'runsc-kvm' }),
  },
  'create: behind a guard': {
    host: {},
    run: (s) =>
      s.createContainer({
        image: 'plain:1',
        ports: [{ containerPort: 1 }],
        network: 'ignored',
        sharedNetworkContainerId: 'guard',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
        runtime: 'runsc-kvm',
      }),
  },
  'create: other names of the runtimes': {
    host: {},
    env: { AGENT_SANDBOX_RUNTIME: 'mine', AGENT_SANDBOX_SHARED_NETNS_RUNTIME: 'mine-net' },
    run: (s) => s.createContainer({ image: 'plain:1', network: 'agents', runtime: 'mine' }),
  },
  'create: virtual machine': {
    host: { images: IMAGES },
    run: (s) =>
      s.createContainer({
        image: 'microvm:1',
        microvm: true,
        env: { A: '1' },
        runtime: 'runc',
        capDrop: ['NET_RAW'],
        sharedNetworkContainerId: 'guard',
        volumes: [{ hostPath: '/opt/agents/1', containerPath: '/app' }],
      }),
  },
  'create: image that is no virtual machine': {
    host: { images: IMAGES },
    run: (s) => s.createContainer({ image: 'mounted:1', microvm: true }),
  },
  'create: fails, the volume is removed': {
    host: { images: IMAGES, created: { errors: { start: [{ message: 'no runtime' }] } } },
    run: (s) => s.createContainer({ image: 'mounted:1' }),
  },
  'create: image has to be pulled': {
    host: { images: IMAGES },
    run: (s) => s.createContainer({ image: 'missing:1' }),
  },
  'update: recreates a container of an old image': {
    host: worker(legacy),
    run: (s) => s.updateContainer('c1', { env: { A: 'new', B: undefined, C: '3' } }),
  },
  'update: recreates into the network of a guard': {
    host: worker(legacy),
    run: (s) =>
      s.updateContainer('c1', { env: {}, sharedNetworkContainerId: 'guard', capDrop: ['NET_ADMIN', 'MKNOD'] }),
  },
  'update: moves the environment into a volume': {
    host: {
      ...worker({ inspect: { ...legacy.inspect, Config: { Image: 'mounted:1', Env: ['PATH=/bin', 'A=1'] } } }),
    },
    run: (s) => s.updateContainer('c1', { env: { B: '2' } }),
  },
  'update: restarts in place': {
    host: worker(mounted(MOUNTED)),
    run: (s) => s.updateContainer('c1', { env: { TOKEN: 'second' } }),
  },
  'update: starts when a restart is refused': {
    host: worker({ ...mounted(MOUNTED), errors: { restart: [{ statusCode: 409, message: 'stopped' }] } }),
    run: (s) => s.updateContainer('c1', { env: { TOKEN: undefined } }),
  },
  'update: another runtime': {
    host: worker(mounted(MOUNTED)),
    run: (s) => s.updateContainer('c1', { runtime: 'runsc-systrap' }),
  },
  'update: virtual machine in place': {
    host: worker(mounted(MICROVM, '/guest')),
    run: (s) => s.updateContainer('c1', { env: { B: '2' }, runtime: 'runc' }),
  },
  'update: virtual machine behind a guard': {
    host: worker({
      ...mounted(MICROVM, '/guest'),
      inspect: {
        ...mounted(MICROVM, '/guest').inspect,
        Config: { Image: 'microvm:1', Env: ['PATH=/bin'], Labels: MICROVM },
      },
    }),
    run: (s) => s.updateContainer('c1', { sharedNetworkContainerId: 'guard', runtime: 'runc' }),
  },
  'update: puts the old one back when it cannot be removed': {
    host: worker({
      ...mounted(MOUNTED),
      errors: { remove: [{ statusCode: 500, message: 'busy' }] },
    }),
    run: (s) => s.updateContainer('c1', { runtime: 'runsc-kvm' }),
  },
  'update: missing container': { host: {}, run: (s) => s.updateContainer('gone', {}) },
  'strategy: restart': { host: worker(mounted(MOUNTED)), run: (s) => s.getEnvironmentApplyStrategy('c1') },
  'strategy: another runtime': {
    host: worker(mounted(MOUNTED)),
    run: (s) => s.getEnvironmentApplyStrategy('c1', 'runsc-kvm'),
  },
  'environment of a container': { host: worker(mounted(MOUNTED)), run: (s) => s.getContainerEnvironmentMap('c1') },
  'delete: with its volume': { host: worker(mounted(MOUNTED)), run: (s) => s.deleteContainer('c1') },
  'delete: by force': {
    host: worker({ errors: { remove: [{ statusCode: 409, message: 'running' }] } }),
    run: (s) => s.deleteContainer('c1'),
  },
  'delete: missing container': { host: {}, run: (s) => s.deleteContainer('gone') },
  start: { host: worker(), run: (s) => s.startContainer('c1') },
  'start: runs already': {
    host: worker({ errors: { start: [{ statusCode: 304, message: 'runs' }] } }),
    run: (s) => s.startContainer('c1'),
  },
  stop: { host: worker(), run: (s) => s.stopContainer('c1') },
  restart: { host: worker(), run: (s) => s.restartContainer('c1') },
  'restart: was stopped': {
    host: worker({ errors: { restart: [{ statusCode: 409, message: 'stopped' }] } }),
    run: (s) => s.restartContainer('c1'),
  },
  'remove by image': {
    host: {
      ...worker(),
      listed: [
        { Id: 'c1', Image: 'old-ssh:1' },
        { Id: 'c2', Image: 'other' },
      ],
    },
    run: (s) => s.removeContainersByImageNameSubstring(['ssh', 'vnc']),
  },
  'rename: needed': { host: worker(), run: (s) => s.renameContainerIfNeeded('c1', 'better') },
  'rename: not needed': { host: worker(), run: (s) => s.renameContainerIfNeeded('c1', 'c1') },
  'network: exists': { host: { networks: { agents: {} } }, run: (s) => s.ensureNetworkExists('agents') },
  'network: is created': { host: {}, run: (s) => s.ensureNetworkExists('agents') },
  'network: with containers': {
    host: {},
    run: (s) => s.createNetwork({ driver: 'overlay', containerIds: ['c1', 'c2'] }),
  },
  'network: is deleted': {
    host: { networks: { agents: { Containers: { c1: {}, c2: {} } } } },
    run: (s) => s.deleteNetwork('agents'),
  },
  'command: text': {
    host: worker({ answers: [{ contains: 'clone', output: ' done \n' }] }),
    run: (s) => s.sendCommandToContainer('c1', `git clone 'https://x y' "a \\"b" c\\ d`),
  },
  'command: list, input, user and variables': {
    host: worker({ ...mounted(MOUNTED), answers: [{ contains: 'sh', output: ' x ', error: 'warning' }] }),
    run: (s) =>
      s.sendCommandToContainer('c1', ['sh', '-c', 'cat'], ['one', 'two\\nthree'], true, {
        user: 'agenstra',
        env: ['PATH=/safe'],
        preserveLeadingWhitespace: true,
      }),
  },
  'command: fails': {
    host: worker({ answers: [{ contains: 'false', error: 'bad', exitCode: 3 }] }),
    run: (s) => s.sendCommandToContainer('c1', 'false', undefined, true, { user: '0' }),
  },
  'command: in a virtual machine': {
    host: worker({ ...mounted(MICROVM, '/guest') }),
    run: (s) => s.sendCommandToContainer('c1', ['id', '-u'], undefined, false, { user: 'agenstra' }),
  },
  'command: output in pieces': {
    host: worker({ ...mounted(MOUNTED), answers: [{ contains: 'run', output: '{"a":1}', error: 'e' }] }),
    run: (s) => collect(s.execCommandStream('c1', 'agent run --json', 'hello\\nworld')),
  },
  'command: watches': {
    host: worker(mounted(MOUNTED)),
    run: async (s) => {
      const watch = await s.startStreamingExec('c1', ['inotifywait', '-m', '/app'], () => undefined);

      await watch.stop();
    },
  },
  'command: collects its output': {
    host: worker({ ...mounted(MOUNTED), answers: [{ contains: 'find', output: '0123456789', exitCode: 1 }] }),
    run: async (s) => {
      const options = { user: 'agenstra', maxBytes: 100, timeoutMs: 1000, acceptExitCodes: [0, 1] };
      const all = await s.collectExecStdout('c1', ['find', '/app'], options);
      const cut = await s.collectExecStdout('c1', ['find', '/app'], { ...options, maxBytes: 4 });

      return [all, cut].map((result) => ({ ...result, stdout: result.stdout.toString() }));
    },
  },
  'file: text': {
    host: worker({ ...mounted(MOUNTED), answers: [{ contains: 'cat', output: ' text \n' }] }),
    run: (s) => s.readFileFromContainer('c1', `/app/it's.txt`),
  },
  'file: bytes': {
    host: worker({ ...mounted(MOUNTED), answers: [{ contains: 'cat', output: ' text \n' }] }),
    run: async (s) =>
      (await s.readFileBytesFromContainer('c1', '/app/a b', { user: 'agenstra', maxBytes: 100 })).toString(),
  },
  'file: missing': {
    host: worker({ answers: [{ contains: 'cat', error: 'No such file or directory', exitCode: 1 }] }),
    run: (s) => s.readFileBytesFromContainer('c1', '/gone', { user: '0', maxBytes: 100 }),
  },
  'file: upload': {
    host: worker(),
    run: (s) =>
      s.putFilesIntoContainer('c1', '/etc/guard', [
        { name: 'a.conf', content: 'text' },
        { name: 'b.bin', content: Buffer.from([1, 2]), mode: 0o600 },
      ]),
  },
  'home directory': {
    host: worker({ answers: [{ contains: 'HOME', output: '/home/me\n' }] }),
    run: (s) => s.getContainerHomeDirectory('c1'),
  },
  'address: network of the agents': {
    host: worker({
      inspect: {
        NetworkSettings: { Networks: { other: { IPAddress: '10.1.0.1' }, agents: { IPAddress: '10.0.0.1' } } },
      },
    }),
    env: { AGENT_DOCKER_NETWORK: ' agents ' },
    run: (s) => s.resolveContainerHttpBaseUrl('c1', 4096),
  },
  'address: port of the host, through the guard': {
    host: {
      containers: {
        c1: { inspect: { HostConfig: { NetworkMode: 'container:guard' } } },
        guard: { inspect: { NetworkSettings: { Ports: { '4096/tcp': [{ HostPort: '49999' }] } } } },
      },
    },
    env: { DOCKER_HOST_GATEWAY: 'host.docker.internal' },
    run: (s) => s.resolveContainerHttpBaseUrl('c1', 4096),
  },
  status: { host: worker(), run: (s) => s.getContainerStatus('c1') },
  statistics: { host: worker(), run: (s) => s.getContainerStats('c1') },
  'workspace folder is mounted': {
    host: worker({ inspect: { Mounts: [{ Source: '/opt/agents', Destination: '/guest/opt/workspace' }] } }),
    run: (s) => s.hasWorkspaceContextMount('c1'),
  },
  summary: { host: worker(), run: (s) => s.inspectContainerSummary('c1') },
  'summary: missing container': { host: {}, run: (s) => s.inspectContainerSummary('gone') },
  'list by label': {
    host: { listed: [{ Id: 'c1', Labels: { a: '1' }, Created: 10 }] },
    run: (s) => s.listContainersByLabel('io.agenstra.worker'),
  },
  logs: { host: worker({ logs: 'old\n\nolder' }), run: (s) => collect(s.getContainerLogs('c1')) },
  'logs since': {
    host: worker({ logs: 'first\nsecond\nthird' }),
    run: (s) => s.getContainerLogsSince('c1', 12.7, 8),
  },
  'image: progress of the pull': { host: { images: IMAGES }, run: (s) => s.ensureImageExists('missing:1') },
  'guard: in the network of the agents': {
    host: {},
    run: (s) =>
      s.createEgressGuardContainer({
        name: 'agenstra-egress-1',
        image: 'guard:1',
        labels: { a: '1' },
        network: 'agents',
        publishPorts: [4096],
        memoryBytes: 5,
      }),
  },
  'guard: with ports of its own': {
    host: {},
    run: (s) => s.createEgressGuardContainer({ name: 'g', image: 'guard:1', labels: {}, publishPorts: [4096, 1] }),
  },
  'guard: does not start': {
    host: { created: { errors: { start: [{ message: 'no' }] } } },
    run: (s) => s.createEgressGuardContainer({ name: 'g', image: 'guard:1', labels: {} }),
  },
  'host: runtimes': {
    host: {
      info: { ServerVersion: '29', Runtimes: { runc: { path: 'runc' }, a: { path: '/a', runtimeArgs: ['-x', 1] } } },
    },
    run: (s) => s.getDockerHostInfo(),
  },
  'image: id': { host: {}, run: (s) => s.getImageId('plain:1') },
  'probe: default runtime': {
    host: { created: PROBE_ANSWERS },
    run: (s) => s.runIsolationProbe({ ...PROBE, expectedRuntime: 'runc' }),
  },
  'probe: shared network': {
    host: { created: PROBE_ANSWERS },
    run: (s) =>
      s.runIsolationProbe({
        ...PROBE,
        runtime: 'runsc-kvm',
        sharedNetworkNamespace: true,
        sharedNetworkNamespaceRuntime: 'runsc-kvm-hostnet',
      }),
  },
  'probe: shared network in the network of the agents': {
    host: { created: PROBE_ANSWERS },
    env: { AGENT_DOCKER_NETWORK: 'agents' },
    run: (s) => s.runIsolationProbe({ ...PROBE, runtime: 'runsc-systrap', sharedNetworkNamespace: true }),
  },
  'probe: no virtualization': {
    host: { created: { errors: { start: [{ message: 'error opening KVM device file' }] } } },
    run: (s) => s.runIsolationProbe({ ...PROBE, runtime: 'runsc-kvm' }),
  },
  'probe: virtual machine': {
    host: { images: IMAGES, created: PROBE_ANSWERS },
    run: (s) => s.runMicrovmProbe({ image: 'microvm:1', ownerImage: 'probe:1', timeoutMs: 60_000 }),
  },
  'probe: virtual machine that shows its files, in the network of the agents': {
    host: {
      images: IMAGES,
      created: { ...PROBE_ANSWERS, archive: buildSingleFileTar('coherence.txt', Buffer.from('agenstra-coherent')) },
    },
    env: { AGENT_DOCKER_NETWORK: 'agents' },
    run: (s) => s.runMicrovmProbe({ image: 'microvm:1', ownerImage: 'probe:1', timeoutMs: 60_000 }),
  },
  'probe: image that is no virtual machine': {
    host: { images: IMAGES },
    run: (s) => s.runMicrovmProbe({ image: 'mounted:1', ownerImage: 'probe:1', timeoutMs: 60_000 }),
  },
  'probe: removes what was left behind': {
    host: { ...worker(), listed: [{ Id: 'c1' }] },
    run: (s) => s.removeStaleIsolationProbes(),
  },
};
const RECORDED = {
  ...RECORDED_COMMANDS,
  ...RECORDED_CREATION,
  ...RECORDED_OTHERS,
  ...RECORDED_PROBES,
  ...RECORDED_UPDATE,
};

/** Arguments for the container runtime and scripts are part of the protection. They only change on purpose. */
describe('what the container runtime is asked for', () => {
  const before = { ...process.env };
  const logs: string[] = [];

  beforeEach(() => {
    nextId = 0;
    logs.length = 0;

    for (const name of Object.keys(process.env)) {
      if (/^(AGENT_|DOCKER_|OPENCODE_)/.test(name)) delete process.env[name];
    }

    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    for (const level of ['log', 'warn', 'error', 'debug'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation(((message: unknown) => void logs.push(`${level}: ${String(message)}`)) as never);
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...before };
  });

  it.each(Object.entries(SCENARIOS))('%s', async (name, { host, env, run }) => {
    Object.assign(process.env, env);

    const { docker, calls } = createDockerRecorder(structuredClone(host));
    const services = await createContainerServices(docker);

    // What Nest says about the module does not belong to the services.
    logs.length = 0;

    const answer = await Promise.resolve()
      .then(() => run(services))
      .catch((error: Error) => `${error.constructor.name}: ${error.message}`);

    expect(Object.keys(RECORDED)).toHaveLength(Object.keys(SCENARIOS).length);
    // The recording is plain JSON, without dates.
    expect(JSON.parse(JSON.stringify({ calls, answer: answer === undefined ? '<undefined>' : answer, logs }))).toEqual(
      RECORDED[name as keyof typeof RECORDED],
    );
  });
});
