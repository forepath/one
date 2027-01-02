import { findParentDirectory, isSameOrBelow, joinLayerFilePath, looksLikeFile } from './layer-file-paths.utils';

describe('layer file paths', () => {
  it('joins paths, also at the top', () => {
    expect(['', '.', './', '/', 'a'].map((parent) => joinLayerFilePath(parent, 'b'))).toEqual([
      'b',
      'b',
      'b',
      '/b',
      'a/b',
    ]);
  });

  it('finds the directory of an entry', () => {
    expect(['a', 'a/b/c', '/a', '/a/b'].map((path) => findParentDirectory(path))).toEqual([null, 'a/b', '/', '/a']);
  });

  it('recognizes files by their ending', () => {
    expect(['a/b.md', 'a.d/b', '.env'].map((path) => looksLikeFile(path))).toEqual([true, false, true]);
  });

  it('knows what belongs to a directory', () => {
    expect([isSameOrBelow('a', 'a'), isSameOrBelow('a/b', 'a'), isSameOrBelow('ab', 'a')]).toEqual([true, true, false]);
  });
});
