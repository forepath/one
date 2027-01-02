import {
  buildEnvironmentMount,
  findEnvironmentMount,
  guestRootForLabels,
  isEnvironmentMountTarget,
  labelsSupportEnvironmentMount,
} from './environment-mount.utils';

const TARGET = '/etc/agenstra/environment';

describe('volume with the environment variables', () => {
  it('is below the guest root in virtual machines', () => {
    const root = guestRootForLabels({ 'io.agenstra.microvm.protocol': '1' });

    expect(root).toBe('/guest');
    expect(guestRootForLabels({})).toBe('');
    expect(guestRootForLabels(null)).toBe('');
    expect(buildEnvironmentMount('v1', root)).toEqual({
      Type: 'volume',
      Source: 'v1',
      Target: `/guest${TARGET}`,
      ReadOnly: false,
    });
    expect(isEnvironmentMountTarget(`/guest${TARGET}`)).toBe(true);
    expect(isEnvironmentMountTarget(TARGET)).toBe(true);
    expect(isEnvironmentMountTarget('/app')).toBe(false);
  });

  it('needs an image that can read it', () => {
    expect(labelsSupportEnvironmentMount({ 'io.agenstra.environment-mount': '1' })).toBe(true);
    expect(labelsSupportEnvironmentMount({ 'io.agenstra.environment-mount': '9' })).toBe(false);
    expect(labelsSupportEnvironmentMount(undefined)).toBe(false);
  });

  it('is only found as a named volume', () => {
    const volume = { Type: 'volume', Name: 'v1', Destination: TARGET };

    expect(findEnvironmentMount({ Mounts: [{ Type: 'bind', Destination: TARGET }, volume] } as never)).toBe(volume);
    expect(findEnvironmentMount({ Mounts: [{ Type: 'bind', Destination: TARGET }] } as never)).toBeUndefined();
    expect(findEnvironmentMount({} as never)).toBeUndefined();
  });
});
