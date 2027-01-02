import { parseGrepHits, parsePathList, parseUnifiedDiffLines, parseWebSearchHits } from './tool-results.utils';

describe('parsePathList', () => {
  it('reads lines and lists', () => {
    expect(parsePathList('a.ts\n\n (truncated)\n b.ts ')).toEqual(['a.ts', 'b.ts']);
    expect(parsePathList(['a', { path: 'b' }, { file: 'c' }, { name: 'd' }, 4])).toEqual(['a', 'b', 'c', 'd']);
    expect(parsePathList({ files: ['a'] })).toEqual(['a']);
    expect(parsePathList(3)).toEqual([]);
  });
});

describe('parseGrepHits', () => {
  it('reads lines with and without a number', () => {
    expect(parseGrepHits('a.ts:3: const x\nb.ts: y\n\nplain')).toEqual([
      { path: 'a.ts', line: 3, snippet: 'const x' },
      { path: 'b.ts', snippet: 'y' },
      { path: 'plain', snippet: '' },
    ]);
  });

  it('reads lists', () => {
    expect(
      parseGrepHits({ matches: ['a:1:x', { file: 'b', lineNumber: 2, lineText: 'y' }, { text: 'z' }, {}, 5] }),
    ).toEqual([
      { path: 'a', line: 1, snippet: 'x' },
      { path: 'b', line: 2, snippet: 'y' },
      { path: '-', line: undefined, snippet: 'z' },
    ]);
    expect(parseGrepHits(undefined)).toEqual([]);
  });
});

describe('parseWebSearchHits', () => {
  it('reads JSON, lists and plain text', () => {
    expect(parseWebSearchHits('{"results":[{"name":"A","link":"u","description":"d"},"B",{}]}')).toEqual([
      { title: 'A', url: 'u', snippet: 'd' },
      { title: 'B' },
      { title: 'Result', url: undefined, snippet: undefined },
    ]);
    expect(parseWebSearchHits('no json')).toEqual([{ title: 'no json', snippet: 'no json' }]);
    expect(parseWebSearchHits({})).toEqual([]);
  });
});

describe('parseUnifiedDiffLines', () => {
  it('knows what each line does', () => {
    expect(parseUnifiedDiffLines('--- a\r\n+++ b\n@@ -1 +1 @@\n-old\n+new\n same').map(({ kind }) => kind)).toEqual([
      'header',
      'header',
      'header',
      'remove',
      'add',
      'context',
    ]);
  });
});
