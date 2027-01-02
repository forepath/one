import {
  childAddonLinksFromLists,
  collectRequiredAddonIds,
  describeChildAddonGraphError,
  expandAddonSelection,
  findChildAddonGraphError,
  mergeChildAddonLinks,
  normalizeChildAddonLists,
  normalizeDeclaredChildAddons,
  type ChildAddonLink,
} from './addon-children.utils';
import { MAX_CHILD_ADDON_DEPTH, MAX_CHILD_ADDONS } from './constants/addon-children.constants';

function graph(edges: Record<string, Array<[string, boolean]>>): (id: string) => ChildAddonLink[] {
  return (id) => (edges[id] ?? []).map(([addonId, mandatory]) => ({ addonId, mandatory }));
}

describe('addon-children.utils', () => {
  describe('normalizeChildAddonLists', () => {
    it('dedupes, trims and keeps mandatory as subset of children', () => {
      expect(normalizeChildAddonLists([' a ', 'a', 'b', 3, ''], ['b', 'x', 'b'])).toEqual({
        childAddonIds: ['a', 'b'],
        mandatoryChildAddonIds: ['b'],
      });
    });

    it('treats non-arrays as empty', () => {
      expect(normalizeChildAddonLists(undefined, 'a')).toEqual({ childAddonIds: [], mandatoryChildAddonIds: [] });
    });
  });

  it('childAddonLinksFromLists marks mandatory links', () => {
    expect(childAddonLinksFromLists(['a', 'b'], ['b'])).toEqual([
      { addonId: 'a', mandatory: false },
      { addonId: 'b', mandatory: true },
    ]);
  });

  it('normalizeDeclaredChildAddons drops blanks and lets mandatory win on duplicates', () => {
    expect(
      normalizeDeclaredChildAddons([
        { addonKey: ' backup ' },
        { addonKey: 'backup', mandatory: true },
        { addonKey: '' },
        null,
        'x',
      ]),
    ).toEqual([{ addonKey: 'backup', mandatory: true }]);
  });

  it('mergeChildAddonLinks unions links (mandatory and declared win)', () => {
    expect(
      mergeChildAddonLinks(
        [{ addonId: 'a', mandatory: false }],
        [
          { addonId: 'a', mandatory: true, declared: true },
          { addonId: 'b', mandatory: false },
        ],
      ),
    ).toEqual([
      { addonId: 'a', mandatory: true, declared: true },
      { addonId: 'b', mandatory: false },
    ]);
  });

  describe('findChildAddonGraphError', () => {
    it('accepts an acyclic graph', () => {
      expect(findChildAddonGraphError('p', ['a'], (id) => ({ a: ['b'], b: [] })[id] ?? [])).toBeNull();
    });

    it('rejects a self reference', () => {
      expect(findChildAddonGraphError('p', ['p'], () => [])).toEqual({ code: 'self_reference', addonId: 'p' });
    });

    it('rejects a cycle back to the parent', () => {
      expect(findChildAddonGraphError('p', ['a'], (id) => ({ a: ['b'], b: ['p'] })[id] ?? [])).toEqual({
        code: 'cycle',
        addonId: 'p',
      });
    });

    it('rejects a cycle below the parent', () => {
      expect(findChildAddonGraphError(null, ['a'], (id) => ({ a: ['b'], b: ['a'] })[id] ?? [])?.code).toBe('cycle');
    });

    it('rejects nesting deeper than the maximum', () => {
      const chain: Record<string, string[]> = {};

      for (let i = 0; i < MAX_CHILD_ADDON_DEPTH + 1; i++) {
        chain[`n${i}`] = [`n${i + 1}`];
      }

      expect(findChildAddonGraphError(null, ['n0'], (id) => chain[id] ?? [])).toEqual({ code: 'too_deep' });
    });

    it('accepts nesting up to the maximum depth', () => {
      const chain: Record<string, string[]> = {};

      for (let i = 0; i < MAX_CHILD_ADDON_DEPTH - 1; i++) {
        chain[`n${i}`] = [`n${i + 1}`];
      }

      expect(findChildAddonGraphError(null, ['n0'], (id) => chain[id] ?? [])).toBeNull();
    });

    it('rejects too many direct children', () => {
      const ids = Array.from({ length: MAX_CHILD_ADDONS + 1 }, (_, i) => `c${i}`);

      expect(findChildAddonGraphError(null, ids, () => [])).toEqual({ code: 'too_many', count: ids.length });
    });

    it('describes every error', () => {
      expect(describeChildAddonGraphError({ code: 'cycle', addonId: 'x' })).toContain('cycle');
      expect(describeChildAddonGraphError({ code: 'self_reference', addonId: 'x' })).toContain('itself');
      expect(describeChildAddonGraphError({ code: 'too_deep' })).toContain(`${MAX_CHILD_ADDON_DEPTH}`);
      expect(describeChildAddonGraphError({ code: 'too_many', count: 60 })).toContain('60');
    });
  });

  describe('expandAddonSelection', () => {
    const childrenOf = graph({
      a: [
        ['b', true],
        ['c', false],
      ],
      b: [['d', true]],
      p: [['a', true]],
    });

    it('adds mandatory children transitively, parent first, and marks them implied when not allowed', () => {
      const result = expandAddonSelection({
        roots: [{ addonId: 'a', mandatory: false }],
        requestedIds: ['a'],
        allowedIds: ['a', 'c'],
        childrenOf,
      });

      expect(result.addonIds).toEqual(['a', 'b', 'd']);
      expect(result.impliedIds.sort()).toEqual(['b', 'd']);
      expect(result.requiredBy).toEqual({ b: ['a'], d: ['b'] });
    });

    it('includes optional children only when requested and allowed', () => {
      expect(
        expandAddonSelection({
          roots: [{ addonId: 'a', mandatory: false }],
          requestedIds: ['a', 'c'],
          allowedIds: ['a', 'c'],
          childrenOf,
        }).addonIds,
      ).toEqual(['a', 'b', 'd', 'c']);

      expect(
        expandAddonSelection({
          roots: [{ addonId: 'a', mandatory: false }],
          requestedIds: ['a', 'c'],
          allowedIds: ['a'],
          childrenOf,
        }).addonIds,
      ).toEqual(['a', 'b', 'd']);
    });

    it('labels mandatory roots and treats them as implied when not allowed', () => {
      const result = expandAddonSelection({
        roots: [{ addonId: 'p', mandatory: true, requiredBy: 'provisioning' }],
        requestedIds: [],
        allowedIds: [],
        childrenOf,
      });

      expect(result.addonIds).toEqual(['p', 'a', 'b', 'd']);
      expect(result.requiredBy['p']).toEqual(['provisioning']);
      expect(result.impliedIds.sort()).toEqual(['a', 'b', 'd', 'p']);
    });

    it('survives cycles in stored data', () => {
      const cyclic = graph({ x: [['y', true]], y: [['x', true]] });

      expect(
        expandAddonSelection({
          roots: [{ addonId: 'x', mandatory: false }],
          requestedIds: ['x'],
          allowedIds: ['x'],
          childrenOf: cyclic,
        }).addonIds,
      ).toEqual(['x', 'y']);
    });

    it('stops expanding at the maximum depth', () => {
      const edges: Record<string, Array<[string, boolean]>> = {};

      for (let i = 0; i < MAX_CHILD_ADDON_DEPTH + 3; i++) {
        edges[`n${i}`] = [[`n${i + 1}`, true]];
      }

      const result = expandAddonSelection({
        roots: [{ addonId: 'n0', mandatory: false }],
        requestedIds: ['n0'],
        allowedIds: ['n0'],
        childrenOf: graph(edges),
      });

      expect(result.addonIds).toHaveLength(MAX_CHILD_ADDON_DEPTH + 1);
    });
  });

  describe('collectRequiredAddonIds', () => {
    const childrenOf = graph({ a: [['b', true]], b: [['c', true]], x: [['b', true]], o: [['z', false]] });

    it('requires roots and the mandatory closure of kept addons, not kept addons themselves', () => {
      expect([...collectRequiredAddonIds({ rootIds: ['r'], keptActiveIds: ['a', 'o'], childrenOf })].sort()).toEqual([
        'b',
        'c',
        'r',
      ]);
    });

    it('returns nothing for addons without mandatory parents', () => {
      expect(collectRequiredAddonIds({ rootIds: [], keptActiveIds: ['b'], childrenOf }).has('b')).toBe(false);
    });
  });
});
