import type { PlanAddonOptionDto } from '../types/billing.types';

import { provisioningOptionalChildIds, resolveOrderAddonSelection } from './order-addon-selection.util';

function option(id: string, overrides: Partial<PlanAddonOptionDto> = {}): PlanAddonOptionDto {
  return {
    id,
    key: id,
    name: id,
    implementationType: 'module',
    periodPrice: 1,
    orderFields: [],
    mandatory: false,
    compatibleProviders: [],
    ...overrides,
  };
}

describe('resolveOrderAddonSelection', () => {
  const options = [
    option('a', {
      childAddons: [
        { addonId: 'b', mandatory: true },
        { addonId: 'c', mandatory: false },
      ],
    }),
    option('b', { childAddons: [{ addonId: 'd', mandatory: true }], onlyAsChild: true }),
    option('c'),
    option('d', { onlyAsChild: true }),
    option('p', { mandatory: true }),
    option('cm', { onlyAsChild: true }),
  ];

  it('locks plan-mandatory addons', () => {
    const result = resolveOrderAddonSelection({ selected: [], options });

    expect(result.addonIds).toEqual(['p']);
    expect(result.locked.get('p')).toEqual([{ kind: 'plan' }]);
  });

  it('selects and locks mandatory children transitively, parent first', () => {
    const result = resolveOrderAddonSelection({ selected: ['a'], options });

    expect(result.addonIds).toEqual(['p', 'a', 'b', 'd']);
    expect(result.locked.get('b')).toEqual([{ kind: 'addon', addonId: 'a' }]);
    expect(result.locked.get('d')).toEqual([{ kind: 'addon', addonId: 'b' }]);
  });

  it('auto-selects optional children once when the parent is newly checked', () => {
    expect(resolveOrderAddonSelection({ selected: ['a'], options, newlyChecked: ['a'] }).addonIds).toContain('c');
    expect(resolveOrderAddonSelection({ selected: ['a'], options }).addonIds).not.toContain('c');
  });

  it('drops children that are only orderable as children once their parent is gone', () => {
    expect(resolveOrderAddonSelection({ selected: ['b', 'd'], options }).addonIds).toEqual(['p']);
  });

  it('locks mandatory children of the provisioning option', () => {
    const result = resolveOrderAddonSelection({
      selected: [],
      options,
      provisioningChildAddons: [{ addonId: 'cm', mandatory: true }],
    });

    expect(result.addonIds).toEqual(['cm', 'p']);
    expect(result.locked.get('cm')).toEqual([{ kind: 'provisioning' }]);
  });

  it('ignores ids that are not plan options', () => {
    expect(resolveOrderAddonSelection({ selected: ['ghost'], options: [] }).addonIds).toEqual([]);
  });

  it('records every requirement of an addon', () => {
    const result = resolveOrderAddonSelection({
      selected: ['a'],
      options: [...options, option('x', { childAddons: [{ addonId: 'b', mandatory: true }] })].map((entry) =>
        entry.id === 'x' ? { ...entry, mandatory: true } : entry,
      ),
    });

    expect(result.locked.get('b')).toEqual([
      { kind: 'addon', addonId: 'x' },
      { kind: 'addon', addonId: 'a' },
    ]);
  });
});

describe('provisioningOptionalChildIds', () => {
  it('returns optional, selectable children only', () => {
    expect(
      provisioningOptionalChildIds(
        [
          { addonId: 'c', mandatory: false },
          { addonId: 'cm', mandatory: true },
          { addonId: 'd', mandatory: false },
          { addonId: 'ghost', mandatory: false },
        ],
        [option('c'), option('cm'), option('d', { onlyAsChild: true })],
      ),
    ).toEqual(['c']);
  });
});

describe('resolveOrderAddonSelection with required modules', () => {
  it('selects the required module of a selected addon and locks it as dependency', () => {
    const result = resolveOrderAddonSelection({
      selected: ['ic'],
      options: [
        option('ic', { childAddons: [{ addonId: 'nm', mandatory: true, declared: true, dependency: true }] }),
        option('nm'),
      ],
    });

    expect(result.addonIds).toEqual(['ic', 'nm']);
    expect(result.locked.get('nm')).toEqual([{ kind: 'dependency', addonId: 'ic' }]);
  });
});
