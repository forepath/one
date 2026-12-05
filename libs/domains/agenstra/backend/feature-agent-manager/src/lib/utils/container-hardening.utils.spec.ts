import { buildWorkerHardeningHostConfig, DEFAULT_AGENT_CONTAINER_PIDS_LIMIT } from './container-hardening.utils';

describe('buildWorkerHardeningHostConfig', () => {
  it('defaults to no-new-privileges and the default pids limit without memory / cpu limits', () => {
    expect(buildWorkerHardeningHostConfig({})).toEqual({
      SecurityOpt: ['no-new-privileges'],
      PidsLimit: DEFAULT_AGENT_CONTAINER_PIDS_LIMIT,
    });
  });

  it('applies configured limits', () => {
    expect(
      buildWorkerHardeningHostConfig({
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
    expect(buildWorkerHardeningHostConfig({ AGENT_CONTAINER_PIDS_LIMIT: '0' }).PidsLimit).toBeUndefined();
    expect(buildWorkerHardeningHostConfig({ AGENT_CONTAINER_PIDS_LIMIT: 'lots' }).PidsLimit).toBe(
      DEFAULT_AGENT_CONTAINER_PIDS_LIMIT,
    );
    expect(buildWorkerHardeningHostConfig({ AGENT_CONTAINER_MEMORY_BYTES: '-1' }).Memory).toBeUndefined();
    expect(buildWorkerHardeningHostConfig({ AGENT_CONTAINER_NANO_CPUS: '1.5' }).NanoCpus).toBeUndefined();
  });

  it('allows opting out of no-new-privileges', () => {
    expect(buildWorkerHardeningHostConfig({ AGENT_CONTAINER_NO_NEW_PRIVILEGES: 'false' }).SecurityOpt).toBeUndefined();
  });

  it('keeps settings of an existing host config and only adds missing ones', () => {
    expect(
      buildWorkerHardeningHostConfig(
        { AGENT_CONTAINER_MEMORY_BYTES: '1024' },
        { SecurityOpt: ['apparmor=docker-default'], PidsLimit: 100, Memory: 2048 },
      ),
    ).toEqual({ SecurityOpt: ['apparmor=docker-default', 'no-new-privileges'] });
    expect(buildWorkerHardeningHostConfig({}, { SecurityOpt: ['no-new-privileges:true'] }).SecurityOpt).toBeUndefined();
  });
});
