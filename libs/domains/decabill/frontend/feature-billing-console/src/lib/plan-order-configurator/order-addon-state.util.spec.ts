import type { PlanAddonOptionDto } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  orderAddonLockHint,
  resolveOrderAddonState,
  switchProvisioningOptionPicks,
  syncOrderAddonConfigs,
  visibleOrderAddonOptions,
} from './order-addon-state.util';

const option = (id: string, extra: Partial<PlanAddonOptionDto> = {}): PlanAddonOptionDto =>
  ({
    id,
    key: id,
    name: `Addon ${id}`,
    implementationType: 'module',
    periodPrice: 0,
    orderFields: [],
    mandatory: false,
    compatibleProviders: [],
    ...extra,
  }) as PlanAddonOptionDto;

describe('order addon state', () => {
  const options = [
    option('parent', {
      childAddons: [
        { addonId: 'locked-child', mandatory: true },
        { addonId: 'optional-child', mandatory: false },
      ],
    }),
    option('locked-child', {
      onlyAsChild: true,
      orderFields: [{ key: 'TOKEN', label: 'Token', required: true, hasDefault: false }],
    }),
    option('optional-child'),
    option('plan-addon', { mandatory: true }),
    option('setup-child', { onlyAsChild: true }),
  ];

  it('ticking a parent selects its children and locks the mandatory ones (not as picks)', () => {
    const state = resolveOrderAddonState({ picks: ['parent'], options, newlyChecked: ['parent'] });

    expect(state.addonIds).toEqual(['plan-addon', 'parent', 'locked-child', 'optional-child']);
    expect(state.locked.get('locked-child')).toEqual([{ kind: 'addon', addonId: 'parent' }]);
    expect(state.locked.get('plan-addon')).toEqual([{ kind: 'plan' }]);
    expect([...state.picks]).toEqual(['parent', 'optional-child']);
  });

  it('unticking the parent releases its locked children but keeps optional picks', () => {
    const ticked = resolveOrderAddonState({ picks: ['parent'], options, newlyChecked: ['parent'] });
    const picks = new Set(ticked.picks);

    picks.delete('parent');

    const state = resolveOrderAddonState({ picks, options });

    expect(state.addonIds).toEqual(['plan-addon', 'optional-child']);
    expect(state.locked.has('locked-child')).toBe(false);
  });

  it('locks mandatory provisioning children and releases them when the option changes', () => {
    const setup = [{ addonId: 'setup-child', mandatory: true }];
    const withSetup = resolveOrderAddonState({ picks: [], options, provisioningChildAddons: setup });

    expect(withSetup.addonIds).toContain('setup-child');
    expect(withSetup.locked.get('setup-child')).toEqual([{ kind: 'provisioning' }]);

    const picks = switchProvisioningOptionPicks(
      withSetup.picks,
      setup,
      [{ addonId: 'optional-child', mandatory: false }],
      options,
    );
    const switched = resolveOrderAddonState({
      picks,
      options,
      provisioningChildAddons: [{ addonId: 'optional-child', mandatory: false }],
    });

    expect(switched.addonIds).toEqual(['optional-child', 'plan-addon']);
  });

  it('prefills empty order fields for newly required addons and drops deselected ones', () => {
    expect(
      syncOrderAddonConfigs(['locked-child', 'parent'], options, { gone: { A: 'x' }, parent: { B: 'y' } }),
    ).toEqual({ 'locked-child': { TOKEN: '' } });
    expect(syncOrderAddonConfigs(['locked-child'], options, { 'locked-child': { TOKEN: 'kept' } })).toEqual({
      'locked-child': { TOKEN: 'kept' },
    });
  });

  it('hides child-only options until they are selected', () => {
    expect(visibleOrderAddonOptions(options, new Set<string>()).map((entry) => entry.id)).toEqual([
      'parent',
      'optional-child',
      'plan-addon',
    ]);
    expect(visibleOrderAddonOptions(options, new Set(['setup-child'])).map((entry) => entry.id)).toContain(
      'setup-child',
    );
  });

  it('names what requires a locked addon', () => {
    expect(orderAddonLockHint([{ kind: 'addon', addonId: 'parent' }], options)).toBe('Required by Addon parent');
    expect(orderAddonLockHint([{ kind: 'provisioning' }], options)).toBe('Required by the selected setup option');
    expect(orderAddonLockHint([{ kind: 'plan' }, { kind: 'addon', addonId: 'parent' }], options)).toBeNull();
    expect(orderAddonLockHint(undefined, options)).toBeNull();
  });

  it('names the dependent of a required module and shows server guard reasons', () => {
    expect(orderAddonLockHint([{ kind: 'dependency', addonId: 'parent' }], options)).toBe('Required by Addon parent');
    expect(
      orderAddonLockHint([{ kind: 'guard', code: 'ADDON_GUARD_REFUSED', reason: 'A change is running' }], options),
    ).toBe('A change is running');
  });

  it('keeps a required module picked when its dependent is unticked', () => {
    const dependencyOptions = [
      option('ic', { childAddons: [{ addonId: 'nm', mandatory: true, declared: true, dependency: true }] }),
      option('nm'),
    ];
    const selected = resolveOrderAddonState({ picks: ['ic'], options: dependencyOptions });

    expect(selected.addonIds).toEqual(['ic', 'nm']);
    expect([...selected.picks]).toEqual(['ic', 'nm']);

    const unticked = resolveOrderAddonState({
      picks: [...selected.picks].filter((id) => id !== 'ic'),
      options: dependencyOptions,
    });

    expect(unticked.addonIds).toEqual(['nm']);
  });
});
