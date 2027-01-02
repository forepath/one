import type { RecordedCalls } from './docker-recorder.testing';

export const RECORDED_OTHERS: RecordedCalls = {
  'environment of a container': {
    calls: ['container[c1].inspect()', 'container[c1].getArchive({"path": "/etc/agenstra/environment/environment"})'],
    answer: {
      PATH: '/bin',
      A: '1',
      HOME_PAGE: 'a=b',
      TOKEN: 'first',
    },
    logs: [],
  },
  'delete: with its volume': {
    calls: [
      'container[c1].inspect()',
      'container[c1].stop()',
      'container[c1].remove()',
      'volume[agenstra-env-old].remove()',
    ],
    answer: '<undefined>',
    logs: [],
  },
  'delete: by force': {
    calls: [
      'container[c1].inspect()',
      'container[c1].stop()',
      'container[c1].remove()',
      'container[c1].remove({"force": true})',
    ],
    answer: '<undefined>',
    logs: ['warn: Container c1 is still running, attempting force removal'],
  },
  'delete: missing container': {
    calls: ['container[gone].inspect()'],
    answer: "NotFoundException: Container with ID 'gone' not found",
    logs: [],
  },
  start: {
    calls: ['container[c1].inspect()', 'container[c1].start()'],
    answer: '<undefined>',
    logs: ['log: Started container c1'],
  },
  'start: runs already': {
    calls: ['container[c1].inspect()', 'container[c1].start()'],
    answer: '<undefined>',
    logs: ['debug: Container c1 is already running'],
  },
  stop: {
    calls: ['container[c1].inspect()', 'container[c1].stop()'],
    answer: '<undefined>',
    logs: ['log: Stopped container c1'],
  },
  restart: {
    calls: ['container[c1].inspect()', 'container[c1].restart()'],
    answer: '<undefined>',
    logs: ['log: Restarted container c1'],
  },
  'restart: was stopped': {
    calls: ['container[c1].inspect()', 'container[c1].restart()', 'container[c1].start()'],
    answer: '<undefined>',
    logs: ['debug: Container c1 is not running, attempting to start it', 'log: Started container c1'],
  },
  'remove by image': {
    calls: [
      'listContainers({"all": true})',
      'container[c1].inspect()',
      'container[c1].stop()',
      'container[c1].remove()',
    ],
    answer: 1,
    logs: ['log: Removed legacy sidecar container c1 (image: old-ssh:1)'],
  },
  'rename: needed': {
    calls: ['container[c1].inspect()', 'container[c1].rename({"name": "better"})'],
    answer: 'renamed',
    logs: [],
  },
  'rename: not needed': {
    calls: ['container[c1].inspect()'],
    answer: 'unchanged',
    logs: [],
  },
  'network: exists': {
    calls: ['network[agents].inspect()'],
    answer: '<undefined>',
    logs: [],
  },
  'network: is created': {
    calls: ['network[agents].inspect()', 'createNetwork({"Name": "agents","Driver": "bridge"})'],
    answer: '<undefined>',
    logs: ['log: Created network agents with ID id-of-agents'],
  },
  'network: with containers': {
    calls: [
      'createNetwork({"Name": "00000000-0000-4000-8000-000000000001","Driver": "overlay"})',
      'network[00000000-0000-4000-8000-000000000001].connect({"Container": "c1"})',
      'network[00000000-0000-4000-8000-000000000001].connect({"Container": "c2"})',
    ],
    answer: 'id-of-00000000-0000-4000-8000-000000000001',
    logs: [
      'debug: Attached container c1 to network 00000000-0000-4000-8000-000000000001',
      'debug: Attached container c2 to network 00000000-0000-4000-8000-000000000001',
      'log: Created network 00000000-0000-4000-8000-000000000001 with ID id-of-00000000-0000-4000-8000-000000000001',
    ],
  },
  'network: is deleted': {
    calls: [
      'network[agents].inspect()',
      'network[agents].disconnect({"Container": "c1"})',
      'network[agents].disconnect({"Container": "c2"})',
      'network[agents].remove()',
    ],
    answer: '<undefined>',
    logs: [
      'debug: Disconnecting 2 containers from network agents',
      'debug: Disconnected container c1 from network agents',
      'debug: Disconnected container c2 from network agents',
      'log: Deleted network agents',
    ],
  },
  'home directory': {
    calls: [
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].inspect()',
      'container[c1].exec({"Cmd": ["sh","-c","printf %s \\"${HOME:-/home/agenstra}\\""],"AttachStdin": false,"AttachStdout": true,"AttachStderr": true,"Tty": false,"User": "agenstra"})',
      'exec.start({"hijack": true,"stdin": false})',
    ],
    answer: '/home/me',
    logs: [],
  },
  'address: network of the agents': {
    calls: ['container[c1].inspect()'],
    answer: 'http://10.0.0.1:4096',
    logs: [],
  },
  'address: port of the host, through the guard': {
    calls: ['container[c1].inspect()', 'container[guard].inspect()'],
    answer: 'http://host.docker.internal:49999',
    logs: [],
  },
  status: {
    calls: ['container[c1].inspect()'],
    answer: {
      running: true,
    },
    logs: [],
  },
  statistics: {
    calls: ['container[c1].inspect()', 'container[c1].stats({"stream": false})'],
    answer: {
      cpu_stats: {},
    },
    logs: [],
  },
  'workspace folder is mounted': {
    calls: ['container[c1].inspect()'],
    answer: true,
    logs: [],
  },
  summary: {
    calls: ['container[c1].inspect()'],
    answer: {
      id: 'c1',
      running: true,
      startedAt: '2026-01-02T03:04:05.000Z',
      networkMode: null,
      labels: {},
    },
    logs: [],
  },
  'summary: missing container': {
    calls: ['container[gone].inspect()'],
    answer: null,
    logs: [],
  },
  'list by label': {
    calls: ['listContainers({"all": true,"filters": {"label": ["io.agenstra.worker"]}})'],
    answer: [
      {
        id: 'c1',
        labels: {
          a: '1',
        },
        createdAt: '1970-01-01T00:00:10.000Z',
      },
    ],
    logs: [],
  },
  logs: {
    calls: [
      'container[c1].inspect()',
      'container[c1].logs({"stdout": true,"stderr": true,"tail": 100,"timestamps": false})',
      'container[c1].logs({"stdout": true,"stderr": true,"follow": true,"tail": 0,"timestamps": false})',
    ],
    answer: ['old', 'older', 'live'],
    logs: [],
  },
  'logs since': {
    calls: ['container[c1].logs({"stdout": true,"stderr": true,"timestamps": true,"follow": false,"since": 12})'],
    answer: 'third',
    logs: [],
  },
  'image: progress of the pull': {
    calls: ['image[missing:1].inspect()', 'pull("missing:1")'],
    answer: '<undefined>',
    logs: ['log: Pulling missing Docker image missing:1'],
  },
  'guard: in the network of the agents': {
    calls: [
      'image[guard:1].inspect()',
      'createContainer({"name": "agenstra-egress-1","Image": "guard:1","Tty": true,"Labels": {"a": "1"},"ExposedPorts": "<undefined>","HostConfig": {"NetworkMode": "agents","PortBindings": "<undefined>","RestartPolicy": {"Name": "unless-stopped"},"CapDrop": ["ALL"],"CapAdd": ["NET_ADMIN","NET_RAW","NET_BIND_SERVICE","SETUID","SETGID","CHOWN","DAC_OVERRIDE","FOWNER","KILL"],"SecurityOpt": ["no-new-privileges"],"Sysctls": {"net.ipv6.conf.all.disable_ipv6": "1","net.ipv6.conf.default.disable_ipv6": "1"},"LogConfig": {"Type": "json-file","Config": {"max-size": "10m","max-file": "2"}},"Memory": 5,"PidsLimit": 256}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'guard: with ports of its own': {
    calls: [
      'image[guard:1].inspect()',
      'createContainer({"name": "g","Image": "guard:1","Tty": true,"Labels": {},"ExposedPorts": {"4096/tcp": {},"1/tcp": {}},"HostConfig": {"NetworkMode": "<undefined>","PortBindings": {"4096/tcp": [{"HostIp": "127.0.0.1"}],"1/tcp": [{"HostIp": "127.0.0.1"}]},"RestartPolicy": {"Name": "unless-stopped"},"CapDrop": ["ALL"],"CapAdd": ["NET_ADMIN","NET_RAW","NET_BIND_SERVICE","SETUID","SETGID","CHOWN","DAC_OVERRIDE","FOWNER","KILL"],"SecurityOpt": ["no-new-privileges"],"Sysctls": {"net.ipv6.conf.all.disable_ipv6": "1","net.ipv6.conf.default.disable_ipv6": "1"},"LogConfig": {"Type": "json-file","Config": {"max-size": "10m","max-file": "2"}},"PidsLimit": 256}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'guard: does not start': {
    calls: [
      'image[guard:1].inspect()',
      'createContainer({"name": "g","Image": "guard:1","Tty": true,"Labels": {},"ExposedPorts": "<undefined>","HostConfig": {"NetworkMode": "<undefined>","PortBindings": "<undefined>","RestartPolicy": {"Name": "unless-stopped"},"CapDrop": ["ALL"],"CapAdd": ["NET_ADMIN","NET_RAW","NET_BIND_SERVICE","SETUID","SETGID","CHOWN","DAC_OVERRIDE","FOWNER","KILL"],"SecurityOpt": ["no-new-privileges"],"Sysctls": {"net.ipv6.conf.all.disable_ipv6": "1","net.ipv6.conf.default.disable_ipv6": "1"},"LogConfig": {"Type": "json-file","Config": {"max-size": "10m","max-file": "2"}},"PidsLimit": 256}})',
      'container[created-1].start()',
      'container[created-1].remove({"force": true})',
    ],
    answer: 'Error: no',
    logs: [],
  },
  'host: runtimes': {
    calls: ['info()'],
    answer: {
      serverVersion: '29',
      kernelVersion: null,
      defaultRuntime: null,
      runtimes: {
        runc: 'runc',
        a: '/a',
      },
      runtimeArgs: {
        runc: null,
        a: ['-x'],
      },
    },
    logs: [],
  },
  'image: id': {
    calls: ['image[plain:1].inspect()'],
    answer: 'sha256:plain:1',
    logs: [],
  },
};
