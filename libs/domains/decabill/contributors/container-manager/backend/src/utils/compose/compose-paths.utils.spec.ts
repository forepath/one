import { cleanPath, isSystemPath, list, resolver } from './compose-paths.utils';

describe('compose-paths.utils', () => {
  it('compares paths as Docker does', () => {
    expect(['/srv//data/', '/srv/./data', '/srv/x/../data', '/'].map(cleanPath)).toEqual([
      '/srv/data',
      '/srv/data',
      '/srv/data',
      '/',
    ]);
  });

  it('knows what belongs to the server', () => {
    expect(['/var/run/docker.sock', '/proc', '/sys/fs/cgroup/', '/etc/localtime'].every(isSystemPath)).toBe(true);
    expect(['/srv/data', '/etc', '/processes', '/var/run/app.sock'].some(isSystemPath)).toBe(false);
  });

  it('puts variables in only when they are known', () => {
    expect(resolver([['DIR', '/srv']])('${DIR}/data')).toBe('/srv/data');
    expect(resolver(null)('${DIR}/data')).toBe('${DIR}/data');
  });

  it('takes everything else for an empty list', () => {
    expect([list(['a']), list('a'), list(null)]).toEqual([['a'], [], []]);
  });
});
