import { fpcSelectTreeRow, type FpcTreeSelection } from './tree-selection.utils';
import { fpcFlattenTree, type FpcTreeNode } from './tree.model';

const NODES: FpcTreeNode[] = [
  {
    id: 'src',
    label: 'src',
    children: [
      { id: 'a', label: 'a' },
      { id: 'b', label: 'b' },
    ],
  },
  { id: 'docs', label: 'docs' },
  { id: 'readme', label: 'readme' },
];
const ROWS = fpcFlattenTree(NODES, new Set(['src']));
const NONE: FpcTreeSelection = { ids: [], anchorId: null };

describe('fpcSelectTreeRow', () => {
  it('selects a node with what is visible below it', () => {
    expect(fpcSelectTreeRow(ROWS, 'src', 'only', NONE)).toEqual({ ids: ['src', 'a', 'b'], anchorId: 'src' });
    expect(fpcSelectTreeRow(fpcFlattenTree(NODES, new Set()), 'src', 'only', NONE).ids).toEqual(['src']);
  });

  it('adds and removes nodes', () => {
    const both = fpcSelectTreeRow(ROWS, 'src', 'toggle', { ids: ['docs'], anchorId: 'docs' });

    expect(both).toEqual({ ids: ['docs', 'src', 'a', 'b'], anchorId: 'src' });
    expect(fpcSelectTreeRow(ROWS, 'src', 'toggle', both)).toEqual({ ids: ['docs'], anchorId: 'src' });
  });

  it('selects a range in both directions from the same start', () => {
    const start: FpcTreeSelection = { ids: ['b'], anchorId: 'b' };

    expect(fpcSelectTreeRow(ROWS, 'readme', 'range', start)).toEqual({ ids: ['b', 'docs', 'readme'], anchorId: 'b' });
    expect(fpcSelectTreeRow(ROWS, 'a', 'range', start).ids).toEqual(['a', 'b']);
  });

  it('starts a range without a start with the node itself', () => {
    expect(fpcSelectTreeRow(ROWS, 'docs', 'range', { ids: ['a'], anchorId: 'gone' })).toEqual({
      ids: ['docs'],
      anchorId: 'docs',
    });
  });

  it('ignores nodes that are not visible', () => {
    expect(fpcSelectTreeRow(ROWS, 'gone', 'only', NONE)).toBe(NONE);
  });
});
