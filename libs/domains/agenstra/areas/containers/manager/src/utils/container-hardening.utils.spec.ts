import type Docker = require('dockerode');

import { DEFAULT_AGENT_CONTAINER_PIDS_LIMIT } from '../constants/container-limits.constants';
import { CONTAINERS_SETTINGS } from '../constants/containers.settings';

import { buildWorkerHardeningHostConfig, microvmHostConfig } from './container-hardening.utils';

/** With these variables set. */
function hardeningFor(env: Record<string, string>, existing?: Docker.HostConfig): Docker.HostConfig {
  const before = { ...process.env };

  Object.assign(process.env, env);

  try {
    return buildWorkerHardeningHostConfig(CONTAINERS_SETTINGS.values, existing);
  } finally {
    process.env = before;
  }
}

describe('buildWorkerHardeningHostConfig', () => {
  it('defaults to no-new-privileges and the default pids limit without memory / cpu limits', () => {
    expect(hardeningFor({})).toEqual({
      SecurityOpt: ['no-new-privileges'],
      PidsLimit: DEFAULT_AGENT_CONTAINER_PIDS_LIMIT,
    });
  });

  it('applies configured limits', () => {
    expect(
      hardeningFor({
        AGENT_CONTAINER_PIDS_LIMIT: '1024',
        AGENT_CONTAINER_MEMORY_BYTES: '4294967296',
        AGENT_CONTAINER_NANO_CPUS: '1500000000',
      }),
    ).toEqual({
      SecurityOpt: ['no-new-privileges'],
      PidsLimit: 1024,
      Memory: 4294967296,
      NanoCpus: 1500000000,
    });
  });

  it('treats a pids limit of 0 as unlimited and ignores invalid values', () => {
    expect(hardeningFor({ AGENT_CONTAINER_PIDS_LIMIT: '0' }).PidsLimit).toBeUndefined();
    expect(hardeningFor({ AGENT_CONTAINER_PIDS_LIMIT: 'lots' }).PidsLimit).toBe(DEFAULT_AGENT_CONTAINER_PIDS_LIMIT);
    expect(hardeningFor({ AGENT_CONTAINER_MEMORY_BYTES: '-1' }).Memory).toBeUndefined();
    expect(hardeningFor({ AGENT_CONTAINER_NANO_CPUS: '1.5' }).NanoCpus).toBeUndefined();
  });

  it('allows opting out of no-new-privileges', () => {
    expect(hardeningFor({ AGENT_CONTAINER_NO_NEW_PRIVILEGES: 'false' }).SecurityOpt).toBeUndefined();
  });

  it('keeps settings of an existing host config and only adds missing ones', () => {
    expect(
      hardeningFor(
        { AGENT_CONTAINER_MEMORY_BYTES: '1024' },
        { SecurityOpt: ['apparmor=docker-default'], PidsLimit: 100, Memory: 2048 },
      ),
    ).toEqual({ SecurityOpt: ['apparmor=docker-default', 'no-new-privileges'] });
    expect(hardeningFor({}, { SecurityOpt: ['no-new-privileges:true'] }).SecurityOpt).toBeUndefined();
  });
});

describe('microvmHostConfig', () => {
  it('gives the container around a virtual machine only the device and the few capabilities it needs', () => {
    expect(microvmHostConfig()).toEqual({
      Runtime: 'runc',
      Init: false,
      Devices: [{ PathOnHost: '/dev/kvm', PathInContainer: '/dev/kvm', CgroupPermissions: 'rwm' }],
      CapDrop: ['ALL'],
      CapAdd: expect.any(Array),
      SecurityOpt: ['no-new-privileges'],
    });
    expect(microvmHostConfig().CapAdd).not.toEqual(expect.arrayContaining(['NET_ADMIN']));
    expect(microvmHostConfig().CapAdd).not.toEqual(expect.arrayContaining(['SYS_ADMIN']));
  });
});
