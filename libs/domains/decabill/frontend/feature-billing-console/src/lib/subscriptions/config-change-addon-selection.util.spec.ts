import type { PlanAddonOptionDto } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  addConfigChangeAddon,
  configChangeAddonLocks,
  removeConfigChangeAddon,
} from './config-change-addon-selection.util';

const option = (id: string, extra: Partial<PlanAddonOptionDto> = {}): PlanAddonOptionDto => ({
  id,
  key: id,
  name: id,
  implementationType: 'module',
  periodPrice: 0,
  orderFields: [],
  mandatory: false,
  compatibleProviders: [],
  ...extra,
});

describe('config change addon selection', () => {
  const options = [
    option('a', {
      childAddons: [
        { addonId: 'b', mandatory: true },
        { addonId: 'opt', mandatory: false },
      ],
    }),
    option('b', { childAddons: [{ addonId: 'c', mandatory: true }] }),
    option('c'),
    option('opt'),
    option('d', { childAddons: [{ addonId: 'c', mandatory: true }] }),
    option('plan', { mandatory: true }),
    option('setup'),
  ];

  it('locks selected addons that stay required', () => {
    const locks = configChangeAddonLocks(['a', 'b', 'c', 'plan', 'setup'], options, [
      { addonId: 'setup', mandatory: true },
    ]);

    expect(locks.get('b')).toEqual([{ kind: 'addon', addonId: 'a' }]);
    expect(locks.get('c')).toEqual([{ kind: 'addon', addonId: 'b' }]);
    expect(locks.get('plan')).toEqual([{ kind: 'plan' }]);
    expect(locks.get('setup')).toEqual([{ kind: 'provisioning' }]);
    expect(locks.has('a')).toBe(false);
  });

  it('never locks addons that are not selected', () => {
    expect(configChangeAddonLocks(['a'], options).has('b')).toBe(false);
    expect(configChangeAddonLocks([], options).has('plan')).toBe(false);
  });

  it('ticking an addon selects its mandatory children transitively and its optional children', () => {
    expect([...addConfigChangeAddon([], 'a', options, new Set(['a', 'b', 'c', 'opt']))]).toEqual([
      'a',
      'b',
      'c',
      'opt',
    ]);
    expect([...addConfigChangeAddon([], 'a', options, new Set(['a', 'b']))]).toEqual(['a', 'b']);
  });

  it('unticking a parent unticks its mandatory children unless still required', () => {
    expect([...removeConfigChangeAddon(['a', 'b', 'c', 'opt'], 'a', options)].sort()).toEqual(['opt']);
    expect([...removeConfigChangeAddon(['a', 'b', 'c', 'd'], 'a', options)].sort()).toEqual(['c', 'd']);
    const setupRequiresB = [{ addonId: 'b', mandatory: true }];

    expect([...removeConfigChangeAddon(['a', 'b', 'c'], 'a', options, setupRequiresB)].sort()).toEqual(['b', 'c']);
  });
});
