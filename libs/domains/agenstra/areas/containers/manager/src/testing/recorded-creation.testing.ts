import type { RecordedCalls } from './docker-recorder.testing';

export const RECORDED_CREATION: RecordedCalls = {
  'create: nothing given': {
    calls: [
      'image[ghcr.io/forepath/agenstra-manager-worker:latest].inspect()',
      'image[ghcr.io/forepath/agenstra-manager-worker:latest].inspect()',
      'createContainer({"Image": "ghcr.io/forepath/agenstra-manager-worker:latest","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "<undefined>","SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: image from the environment, limits': {
    calls: [
      'image[default:1].inspect()',
      'image[default:1].inspect()',
      'createContainer({"Image": "default:1","Env": ["A=1","B="],"ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "<undefined>","SecurityOpt": ["no-new-privileges"],"PidsLimit": 77,"Memory": 1000,"NanoCpus": 2000}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: without protection against new privileges and without a limit': {
    calls: [
      'image[plain:1].inspect()',
      'image[plain:1].inspect()',
      'createContainer({"Image": "plain:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "<undefined>"}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: everything, environment in a volume': {
    calls: [
      'image[mounted:1].inspect()',
      'image[mounted:1].inspect()',
      'createVolume({"Name": "agenstra-env-00000000-0000-4000-8000-000000000001","Labels": {"io.agenstra.environment-volume": "true"}})',
      'createContainer({"name": "agenstra-worker-1","Labels": {"io.agenstra.worker": "1"},"Image": "mounted:1","Env": "<undefined>","ExposedPorts": {"4096/tcp": {},"53/udp": {}},"HostConfig": {"Binds": ["/opt/agents/1:/app","/opt/agents:/opt/workspace:ro"],"Mounts": [{"Type": "volume","Source": "agenstra-env-00000000-0000-4000-8000-000000000001","Target": "/etc/agenstra/environment","ReadOnly": false}],"PortBindings": {"4096/tcp": [{"HostPort": "<undefined>"}],"53/udp": [{"HostPort": "5353","HostIp": "127.0.0.1"}]},"AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "agents","CapDrop": ["NET_RAW"],"SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096,"Runtime": "runsc-systrap-hostnet"}})',
      'container[created-1].putArchive("Buffer(2048) 0ac55eaa65d10e97f02cb3a8dc1b97354f31984625a28bdde39ea753486c107b", {"path": "/etc/agenstra/environment"})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [
      'warn: Skipping environment variable with an invalid name',
      'warn: Skipping environment variable NUL: value contains a NUL character',
    ],
  },
  'create: gVisor with KVM on the default network': {
    calls: [
      'image[plain:1].inspect()',
      'image[plain:1].inspect()',
      'createContainer({"Image": "plain:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "<undefined>","SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096,"Runtime": "runsc-kvm"}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: behind a guard': {
    calls: [
      'image[plain:1].inspect()',
      'image[plain:1].inspect()',
      'createContainer({"Image": "plain:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "container:guard","CapDrop": ["NET_ADMIN","NET_RAW"],"SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096,"Runtime": "runsc-kvm-hostnet"}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: other names of the runtimes': {
    calls: [
      'image[plain:1].inspect()',
      'image[plain:1].inspect()',
      'createContainer({"Image": "plain:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "agents","SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096,"Runtime": "mine-net"}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: virtual machine': {
    calls: [
      'image[microvm:1].inspect()',
      'image[microvm:1].inspect()',
      'image[microvm:1].inspect()',
      'createVolume({"Name": "agenstra-env-00000000-0000-4000-8000-000000000001","Labels": {"io.agenstra.environment-volume": "true"}})',
      'createContainer({"Image": "microvm:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": ["/opt/agents/1:/guest/app"],"Mounts": [{"Type": "volume","Source": "agenstra-env-00000000-0000-4000-8000-000000000001","Target": "/guest/etc/agenstra/environment","ReadOnly": false}],"PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "container:guard","CapDrop": ["ALL"],"SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096,"Runtime": "runc","Init": false,"Devices": [{"PathOnHost": "/dev/kvm","PathInContainer": "/dev/kvm","CgroupPermissions": "rwm"}],"CapAdd": ["CHOWN","DAC_OVERRIDE","FOWNER","FSETID","SETUID","SETGID","MKNOD","KILL","SETPCAP","SYS_CHROOT"]}})',
      'container[created-1].putArchive("Buffer(2048) 0ac55eaa65d10e97f02cb3a8dc1b97354f31984625a28bdde39ea753486c107b", {"path": "/guest/etc/agenstra/environment"})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: [],
  },
  'create: image that is no virtual machine': {
    calls: ['image[mounted:1].inspect()', 'image[mounted:1].inspect()'],
    answer:
      'BadRequestException: Image mounted:1 is not a microVM worker image for bridge protocol 1 (E_MICROVM_IMAGE_UNSUPPORTED)',
    logs: [],
  },
  'create: fails, the volume is removed': {
    calls: [
      'image[mounted:1].inspect()',
      'image[mounted:1].inspect()',
      'createVolume({"Name": "agenstra-env-00000000-0000-4000-8000-000000000001","Labels": {"io.agenstra.environment-volume": "true"}})',
      'createContainer({"Image": "mounted:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": [{"Type": "volume","Source": "agenstra-env-00000000-0000-4000-8000-000000000001","Target": "/etc/agenstra/environment","ReadOnly": false}],"PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "<undefined>","SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096}})',
      'container[created-1].putArchive("Buffer(1536) 7846730f1a0a8a3922e7cadaefa5f760f886ef423d3b14791ddbe275045c518f", {"path": "/etc/agenstra/environment"})',
      'container[created-1].start()',
      'volume[agenstra-env-00000000-0000-4000-8000-000000000001].remove()',
    ],
    answer: 'Error: no runtime',
    logs: [],
  },
  'create: image has to be pulled': {
    calls: [
      'image[missing:1].inspect()',
      'pull("missing:1")',
      'image[missing:1].inspect()',
      'createContainer({"Image": "missing:1","Env": "<undefined>","ExposedPorts": "<undefined>","HostConfig": {"Binds": "<undefined>","Mounts": "<undefined>","PortBindings": "<undefined>","AutoRemove": false,"RestartPolicy": {"Name": "unless-stopped"},"NetworkMode": "<undefined>","SecurityOpt": ["no-new-privileges"],"PidsLimit": 4096}})',
      'container[created-1].start()',
    ],
    answer: 'created-1',
    logs: ['log: Pulling missing Docker image missing:1'],
  },
};
