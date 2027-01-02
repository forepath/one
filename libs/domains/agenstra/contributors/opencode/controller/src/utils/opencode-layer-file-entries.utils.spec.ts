import type { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';

import {
  appliesToClient,
  containsProtectedPath,
  listDirectChildren,
  listPathsOfOtherLayers,
  orderForEmit,
  toLayerFileResponse,
  toLayerRootResponse,
} from './opencode-layer-file-entries.utils';

describe('entries of a layer', () => {
  const file = (path: string, rest: Partial<OpencodeLayerFileEntity> = {}): OpencodeLayerFileEntity =>
    ({ path, entryKind: 'file', scope: 'global', clientId: null, ...rest }) as OpencodeLayerFileEntity;

  it('creates folders before files and outer folders first', () => {
    const ordered = orderForEmit([
      file('a.md'),
      file('skills/deep', { entryKind: 'directory' }),
      file('skills', { entryKind: 'directory' }),
    ]);

    expect(ordered.map(({ path }) => path)).toEqual(['skills', 'skills/deep', 'a.md']);
  });

  it('derives folders from the files in them, folders first', () => {
    expect(listDirectChildren('skills', [file('skills/b.md'), file('skills/nested/a.md'), file('other.md')])).toEqual([
      { name: 'nested', path: 'skills/nested', entryKind: 'directory' },
      { name: 'b.md', path: 'skills/b.md', entryKind: 'file' },
    ]);
  });

  it('keeps absolute paths apart at the top', () => {
    expect(listDirectChildren('.', [file('/opt/a.md'), file('docs/b.md')]).map(({ path }) => path)).toEqual([
      'docs',
      '/opt',
    ]);
    expect(listDirectChildren('/', [file('/opt/a.md')])).toEqual([
      { name: 'opt', path: '/opt', entryKind: 'directory' },
    ]);
  });

  it('protects what other layers bring to the same environment', () => {
    const files = [
      file('/opt/skills/own.md', { scope: 'workspace', clientId: 'c1' }),
      file('/opt/skills/all/keep.md'),
      file('/opt/skills/foreign.md', { scope: 'workspace', clientId: 'c2' }),
    ];
    const kept = listPathsOfOtherLayers(files, { scope: 'workspace', clientId: 'c1' }, 'c1');

    expect([...kept]).toEqual(['/opt/skills/all/keep.md', '/opt', '/opt/skills', '/opt/skills/all']);
    expect(containsProtectedPath('/opt/skills/all', new Set(['/opt/skills/all/keep.md']))).toBe(true);
    expect(containsProtectedPath('/opt/skills/orphan.md', kept)).toBe(false);
    expect([...listPathsOfOtherLayers(files, { scope: 'global', clientId: null }, 'c1')]).toContain(
      '/opt/skills/own.md',
    );
    expect(files.map((entry) => appliesToClient(entry, 'c1'))).toEqual([true, true, false]);
  });

  it('answers with empty texts instead of missing ones', () => {
    expect(toLayerFileResponse(file('./a.md', { entryKind: undefined, content: null }))).toMatchObject({
      emittedPath: 'a.md',
      entryKind: 'file',
      content: '',
    });
    expect(toLayerRootResponse('workspace', 'c1')).toMatchObject({ path: '.', entryKind: 'directory', clientId: 'c1' });
  });
});
