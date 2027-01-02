import { BadRequestException, NotFoundException } from '@nestjs/common';

import { OpencodeLayerFileStorageService } from './opencode-layer-file-storage.service';

describe('OpencodeLayerFileStorageService', () => {
  const owner = { scope: 'workspace' as const, clientId: 'c1' };
  const setup = () => {
    const rows = new Map<string, { path: string; entryKind: string; content: string | null }>();
    const below = (prefix: string) => [...rows.values()].filter(({ path }) => path.startsWith(prefix));
    const files = {
      findByPath: jest.fn(async ({ path }: { path: string }) => rows.get(path) ?? null),
      listByPathPrefix: jest.fn(async (_owner: object, prefix: string) => below(prefix)),
      hasEntriesBelow: jest.fn(async ({ path }: { path: string }) => below(`${path}/`).length > 0),
      create: jest.fn((row: object) => row),
      save: jest.fn(async (row: { path: string; entryKind: string; content: string | null }) => {
        rows.set(row.path, row);

        return row;
      }),
      remove: jest.fn(async (removed: { path: string } | { path: string }[]) => {
        for (const { path } of [removed].flat()) rows.delete(path);
      }),
    };

    return { rows, storage: new OpencodeLayerFileStorageService(files as never) };
  };

  it('creates the folders on the way to a file', async () => {
    const { rows, storage } = setup();

    await storage.write(owner, './skills/review/SKILL.md', 'text');

    expect([...rows.values()].map(({ path, entryKind }) => [path, entryKind])).toEqual([
      ['skills', 'directory'],
      ['skills/review', 'directory'],
      ['skills/review/SKILL.md', 'file'],
    ]);
  });

  it('replaces the content of a file, never a folder', async () => {
    const { rows, storage } = setup();

    await storage.write(owner, 'docs/a.md', 'one');
    await storage.write(owner, 'docs/a.md', 'two');
    expect(rows.get('docs/a.md')?.content).toBe('two');
    await expect(storage.write(owner, 'docs', 'x')).rejects.toThrow('Cannot write content to directory: docs');
    await expect(storage.write(owner, 'docs/a.md/b.md', 'x')).rejects.toThrow(
      'Cannot create under file path: docs/a.md',
    );
  });

  it('creates a path only once, as a folder when it has no file ending', async () => {
    const { storage } = setup();

    await expect(storage.create(owner, { path: 'docs' })).resolves.toMatchObject({
      entryKind: 'directory',
      content: null,
    });
    await expect(storage.create(owner, { path: 'docs' })).rejects.toThrow(BadRequestException);
    await expect(storage.create(owner, { path: 'b.md' })).resolves.toMatchObject({ entryKind: 'file', content: '' });
  });

  it('removes a folder with its content and the folders that are empty afterwards', async () => {
    const { rows, storage } = setup();

    await storage.write(owner, 'a/b/c/d.md', 'x');
    await storage.write(owner, 'a/e.md', 'x');

    await expect(storage.remove(owner, 'a/b/c')).resolves.toBe('a/b/c');
    expect([...rows.keys()]).toEqual(['a', 'a/e.md']);
    await expect(storage.remove(owner, 'a/b/c')).resolves.toBeNull();
  });

  it('lists a folder, and nothing for a file', async () => {
    const { storage } = setup();

    await storage.write(owner, 'docs/a.md', 'x');
    await expect(storage.list(owner, './')).resolves.toEqual({
      path: '.',
      entries: [{ name: 'docs', path: 'docs', entryKind: 'directory' }],
    });
    await expect(storage.list(owner, 'docs/a.md')).resolves.toEqual({ path: 'docs/a.md', entries: [] });
    await expect(storage.getFile(owner, 'docs/a.md')).resolves.toMatchObject({ content: 'x' });
    await expect(storage.getFile(owner, 'docs')).rejects.toThrow(NotFoundException);
    await expect(storage.find(owner, 'other.md')).resolves.toBeNull();
  });
});
