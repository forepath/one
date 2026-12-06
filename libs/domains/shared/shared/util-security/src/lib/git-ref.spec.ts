import { isSafeGitRef } from './git-ref';

describe('isSafeGitRef', () => {
  it('accepts ordinary branch and tag names', () => {
    for (const ref of ['main', 'HEAD', 'feature/new-ui', 'release/1.2.3', 'fix_bug-12', 'v1.0.0']) {
      expect(isSafeGitRef(ref)).toBe(true);
    }
  });

  it('rejects option injection and unsafe characters', () => {
    for (const ref of ['-delete', '--upload-pack=x', 'a b', 'a;rm', 'a$(x)', 'a`x`', 'a~1', 'a^', 'a:b', 'a\\b', 'ä']) {
      expect(isSafeGitRef(ref)).toBe(false);
    }
  });

  it('rejects git-invalid shapes', () => {
    for (const ref of ['', '/main', '.hidden', 'main/', 'main.', 'main.lock', 'a..b', 'a//b', 'a/.b', 'a@{1}']) {
      expect(isSafeGitRef(ref)).toBe(false);
    }
  });

  it('rejects overly long and non-string values', () => {
    expect(isSafeGitRef('a'.repeat(256))).toBe(false);
    expect(isSafeGitRef('a'.repeat(255))).toBe(true);
    expect(isSafeGitRef(undefined)).toBe(false);
    expect(isSafeGitRef(42)).toBe(false);
  });
});
