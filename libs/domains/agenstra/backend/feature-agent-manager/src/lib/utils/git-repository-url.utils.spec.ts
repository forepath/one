import { isSameGitRepositoryOrigin, parseGitRepositoryOrigin } from './git-repository-url.utils';

describe('git repository URL utils', () => {
  it.each([
    ['https://github.com/org/repo.git', { scheme: 'https', host: 'github.com', port: 443 }],
    ['https://GitLab.Example.com:8443/group/repo', { scheme: 'https', host: 'gitlab.example.com', port: 8443 }],
    ['ssh://git@git.example.com:2222/org/repo.git', { scheme: 'ssh', host: 'git.example.com', port: 2222 }],
    ['ssh://git.example.com/org/repo.git', { scheme: 'ssh', host: 'git.example.com', port: 22 }],
    ['git@github.com:org/repo.git', { scheme: 'ssh', host: 'github.com', port: 22 }],
  ])('parses %p', (url, origin) => {
    expect(parseGitRepositoryOrigin(url)).toEqual(origin);
  });

  it.each([
    'http://github.com/org/repo.git',
    'https://user:token@github.com/org/repo.git',
    'https://token@github.com/org/repo.git',
    'ssh://git:secret@github.com/org/repo.git',
    'https://github.com/org/repo.git\nmachine evil',
    'https://github.com/org/my repo.git',
    'git@github.com:-oProxyCommand=id',
    'git@-oProxyCommand=id:repo',
    'file:///etc/passwd',
    'ext::sh -c id',
    '--upload-pack=id',
    'https://github.com/',
    '',
    undefined,
    `https://github.com/${'a'.repeat(2100)}`,
  ])('rejects %p', (url) => {
    expect(parseGitRepositoryOrigin(url)).toBeNull();
  });

  it('compares scheme, host and port', () => {
    expect(isSameGitRepositoryOrigin('https://github.com/a/b.git', 'https://github.com/c/d.git')).toBe(true);
    expect(isSameGitRepositoryOrigin('git@github.com:a/b.git', 'ssh://git@github.com/c/d.git')).toBe(true);
    expect(isSameGitRepositoryOrigin('https://github.com/a/b.git', 'git@github.com:a/b.git')).toBe(false);
    expect(isSameGitRepositoryOrigin('https://github.com/a/b.git', 'https://github.com:8443/a/b.git')).toBe(false);
    expect(isSameGitRepositoryOrigin('https://evil.example.com/a/b.git', 'https://github.com/a/b.git')).toBe(false);
    expect(isSameGitRepositoryOrigin('https://github.com/a/b.git', undefined)).toBe(false);
  });
});
