import { join, resolve } from 'node:path';

import { resolveRequestPathWithinRoot } from './request-path';

describe('resolveRequestPathWithinRoot', () => {
  const root = resolve('/srv/app/browser/en');

  it('resolves plain asset paths inside the root', () => {
    expect(resolveRequestPathWithinRoot(root, '/assets/monaco/esm/vs/editor/editor.main.js')).toBe(
      join(root, 'assets', 'monaco', 'esm', 'vs', 'editor', 'editor.main.js'),
    );
    expect(resolveRequestPathWithinRoot(root, 'assets//monaco/file.css')).toBe(
      join(root, 'assets', 'monaco', 'file.css'),
    );
  });

  it('decodes regular percent-encoding', () => {
    expect(resolveRequestPathWithinRoot(root, '/assets/my%20file.png')).toBe(join(root, 'assets', 'my file.png'));
  });

  it('rejects dot segments (the live Monaco fallback traversal)', () => {
    expect(resolveRequestPathWithinRoot(root, '/assets/monaco/esm/vs/../../../../../../etc/passwd')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/assets/monaco/esm/vs/editor/../editor.main')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/./index.html')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/..')).toBeNull();
  });

  it('rejects encoded dots, slashes, backslashes and NUL', () => {
    expect(resolveRequestPathWithinRoot(root, '/assets/%2e%2e/%2E%2E/etc/passwd')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/assets/..%2fsecret')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/assets/..%5csecret')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/assets/file.js%00.png')).toBeNull();
  });

  it('rejects raw backslashes, NUL bytes and malformed encodings', () => {
    expect(resolveRequestPathWithinRoot(root, '/assets\\..\\..\\secret')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/assets/file\0.js')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/assets/%E0%A4%A')).toBeNull();
  });

  it('rejects empty paths and the root itself', () => {
    expect(resolveRequestPathWithinRoot(root, '')).toBeNull();
    expect(resolveRequestPathWithinRoot(root, '/')).toBeNull();
  });
});
