import { serializeEnvironmentFile } from '../utils/agent-environment-file.utils';
import { buildSingleFileTar } from '../utils/flat-tar.utils';

import type { FakeContainer, FakeHost } from './docker-recorder.testing';

export const MOUNTED = { 'io.agenstra.environment-mount': '1' };
export const MICROVM = { ...MOUNTED, 'io.agenstra.microvm.protocol': '1' };
const ENVIRONMENT = buildSingleFileTarAt(0);

function buildSingleFileTarAt(time: number): Buffer {
  const now = jest.spyOn(Date, 'now').mockReturnValue(time);
  const archive = buildSingleFileTar('environment', serializeEnvironmentFile({ TOKEN: 'first', HOME_PAGE: 'a=b' }));

  now.mockRestore();

  return archive;
}

export const mounted = (labels: Record<string, string>, root = ''): FakeContainer => ({
  archive: ENVIRONMENT,
  inspect: {
    Name: '/agenstra-worker-1',
    Config: { Image: 'mounted:1', Env: ['PATH=/bin', 'A=1'], Labels: labels },
    HostConfig: {
      NetworkMode: 'bridge',
      Runtime: 'runc',
      Mounts: [{ Type: 'volume', Source: 'agenstra-env-old', Target: `${root}/etc/agenstra/environment` }],
    },
    Mounts: [
      { Type: 'volume', Name: 'agenstra-env-old', Destination: `${root}/etc/agenstra/environment`, RW: true },
      { Type: 'bind', Source: '/opt/agents/1', Destination: `${root}/app`, RW: true },
    ],
  },
});
export const legacy: FakeContainer = {
  inspect: {
    Name: '/agenstra-worker-1',
    Config: {
      Image: 'legacy:1',
      Env: ['PATH=/bin', 'A=1', 'B=2'],
      Labels: { 'io.agenstra.worker': '1' },
      ExposedPorts: { '4096/tcp': {} },
    },
    HostConfig: {
      NetworkMode: 'agents',
      CapDrop: ['MKNOD'],
      SecurityOpt: ['seccomp=unconfined'],
      PortBindings: { '4096/tcp': [{ HostPort: '1' }] },
      Dns: ['10.0.0.1'],
      RestartPolicy: { Name: 'unless-stopped' },
    },
    NetworkSettings: { Networks: { agents: {}, second: {} } },
    Mounts: [
      { Type: 'bind', Source: '/opt/agents/1', Destination: '/app', RW: true },
      { Type: 'volume', Name: 'cache', Source: '/var/lib/x', Destination: '/cache', RW: false },
      { Type: 'tmpfs', Destination: '/tmp' },
    ],
  },
};
export const IMAGES: FakeHost['images'] = {
  'mounted:1': { labels: MOUNTED, env: ['PATH=/bin'] },
  'microvm:1': { labels: MICROVM, env: ['PATH=/bin'] },
  'missing:1': null,
};
export const worker = (more: Partial<FakeContainer> = {}): FakeHost => ({ images: IMAGES, containers: { c1: more } });
export const PROBE_ANSWERS: FakeContainer = {
  logs: 'agenstra-probe-stdout\nagenstra-probe-stderr\n',
  answers: [
    { contains: 'exit 7', exitCode: 7 },
    { contains: 'id -u', output: '65534\r\n' },
    { contains: 'dmesg', output: 'Starting gVisor...' },
    { contains: 'http.server', output: '' },
    { contains: 'urlopen', output: 'agenstra-netns-ok\n' },
  ],
};
export const PROBE = { image: 'probe:1', timeoutMs: 60_000 };
