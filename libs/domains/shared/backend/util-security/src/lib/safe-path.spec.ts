import { join, resolve } from 'node:path';

import { resolvePathWithin } from './safe-path';

describe('resolvePathWithin', () => {
  const root = resolve('/srv/workspace');

  it('resolves relative paths inside the root', () => {
    expect(resolvePathWithin(root, 'src/app.ts')).toBe(join(root, 'src/app.ts'));
    expect(resolvePathWithin(root, './a/./b')).toBe(join(root, 'a/b'));
    expect(resolvePathWithin(root, 'a/../b')).toBe(join(root, 'b'));
    expect(resolvePathWithin(root, '')).toBe(root);
  });

  it('rejects .. traversal out of the root', () => {
    expect(resolvePathWithin(root, '..')).toBeNull();
    expect(resolvePathWithin(root, '../etc/passwd')).toBeNull();
    expect(resolvePathWithin(root, 'a/../../etc/passwd')).toBeNull();
    expect(resolvePathWithin(root, '../workspace2/file')).toBeNull();
  });

  it('confines absolute paths to the root instead of following them', () => {
    expect(resolvePathWithin(root, '/etc/passwd')).toBe(join(root, 'etc/passwd'));
    expect(resolvePathWithin(root, '/../../etc/passwd')).toBeNull();
  });

  it('rejects backslashes (on POSIX) and NUL bytes', () => {
    expect(resolvePathWithin(root, '..\\..\\etc\\passwd')).toBeNull();
    expect(resolvePathWithin(root, 'a\\b')).toBeNull();
    expect(resolvePathWithin(root, 'file.txt\0.png')).toBeNull();
  });

  it('rejects non-string input', () => {
    expect(resolvePathWithin(root, undefined as unknown as string)).toBeNull();
    expect(resolvePathWithin(root, 42 as unknown as string)).toBeNull();
  });
});
