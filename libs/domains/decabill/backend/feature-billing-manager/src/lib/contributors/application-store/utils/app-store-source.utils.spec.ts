import { fetchAttempts, isValidRef, parseRepositoryUrl } from './app-store-source.utils';

describe('repository sources', () => {
  it('accepts https and SSH URLs only (http in development)', () => {
    expect(
      parseRepositoryUrl('https://github.com/forepath/application-templates.git', { allowInsecure: false }),
    ).toEqual(expect.objectContaining({ transport: 'https', host: 'github.com' }));
    expect(
      parseRepositoryUrl('git@github.com:forepath/application-templates.git', { allowInsecure: false })?.transport,
    ).toBe('ssh');
    expect(parseRepositoryUrl('ssh://git@git.example.com:2222/apps.git', { allowInsecure: false })?.port).toBe(2222);
    expect(parseRepositoryUrl('http://host.docker.internal:8080/repo/.git', { allowInsecure: false })).toBeNull();
    expect(parseRepositoryUrl('http://host.docker.internal:8080/repo/.git', { allowInsecure: true })?.transport).toBe(
      'http',
    );

    for (const bad of [
      'file:///etc/passwd',
      'ext::sh -c touch% /tmp/x',
      'https://user:token@github.com/a/b.git',
      'https://github.com/../etc',
      '/srv/repo',
      '--upload-pack=touch /tmp/x',
    ]) {
      expect(parseRepositoryUrl(bad, { allowInsecure: true })).toBeNull();
    }
  });

  it('tries SSH first with a key, then https', () => {
    const https = parseRepositoryUrl('https://github.com/forepath/application-templates.git', {
      allowInsecure: false,
    })!;

    expect(fetchAttempts(https, { hasSshKey: true }).map((attempt) => attempt.url)).toEqual([
      'git@github.com:forepath/application-templates.git',
      'https://github.com/forepath/application-templates.git',
    ]);
    expect(fetchAttempts(https, { hasSshKey: false }).map((attempt) => attempt.transport)).toEqual(['https']);

    const ssh = parseRepositoryUrl('git@github.com:forepath/application-templates.git', { allowInsecure: false })!;

    expect(fetchAttempts(ssh, { hasSshKey: true }).map((attempt) => attempt.url)).toEqual([
      'git@github.com:forepath/application-templates.git',
      'https://github.com/forepath/application-templates.git',
    ]);
  });

  it('validates refs', () => {
    expect(isValidRef('main')).toBe(true);
    expect(isValidRef('release/1.2')).toBe(true);
    expect(isValidRef('-x')).toBe(false);
    expect(isValidRef('a..b')).toBe(false);
    expect(isValidRef('x.lock')).toBe(false);
  });
});
