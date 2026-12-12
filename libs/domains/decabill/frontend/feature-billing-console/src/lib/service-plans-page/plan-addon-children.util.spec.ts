import type {
  AddonResponse,
  CloudInitConfigResponse,
  IntegratedStackChildAddons,
} from '@forepath/decabill/frontend/data-access-billing-console';

import {
  childAddonClosure,
  childAddonLinksOf,
  computePlanAddonLocks,
  provisioningOptionChildLinks,
  type PlanChildAddonSources,
} from './plan-addon-children.util';

const addon = (id: string, extra: Partial<AddonResponse> = {}): AddonResponse =>
  ({ id, key: id, name: id, compatibleProviders: [], ...extra }) as unknown as AddonResponse;

describe('plan addon children', () => {
  const addons = [
    addon('a', { childAddonIds: ['b', 'opt'], mandatoryChildAddonIds: ['b'] }),
    addon('b', { declaredChildAddons: [{ addonId: 'c', mandatory: true, declared: true }] }),
    addon('c'),
    addon('opt'),
  ];
  const sources: PlanChildAddonSources = {
    addons,
    cloudInitConfigs: [
      { id: 'cfg', name: 'Setup', childAddonIds: ['opt', 'c'], mandatoryChildAddonIds: ['c'] },
    ] as unknown as CloudInitConfigResponse[],
    integratedStacks: [
      {
        key: 'agenstra-controller',
        displayName: 'Agenstra Controller',
        external: false,
        editable: true,
        childAddonIds: [],
        mandatoryChildAddonIds: [],
        declaredChildAddons: [{ addonId: 'b', mandatory: true, declared: true }],
      },
    ] as IntegratedStackChildAddons[],
  };

  it('merges stored and declared children', () => {
    expect(
      childAddonLinksOf({
        childAddonIds: ['x', 'y'],
        mandatoryChildAddonIds: ['x'],
        declaredChildAddons: [{ addonId: 'y', mandatory: true, declared: true }],
      }),
    ).toEqual([
      { addonId: 'x', mandatory: true },
      { addonId: 'y', mandatory: true, declared: true },
    ]);
    expect(childAddonLinksOf(undefined)).toEqual([]);
  });

  it('resolves the children of provisioning options', () => {
    expect(provisioningOptionChildLinks('custom:cfg', sources).map((link) => link.addonId)).toEqual(['opt', 'c']);
    expect(provisioningOptionChildLinks('integrated:agenstra-controller', sources)).toEqual([
      { addonId: 'b', mandatory: true, declared: true },
    ]);
    expect(provisioningOptionChildLinks('none', sources)).toEqual([]);
  });

  it('collects all children transitively, only known addons', () => {
    expect(childAddonClosure(childAddonLinksOf(addons[0]), addons)).toEqual(['b', 'c', 'opt']);
    expect(childAddonClosure(childAddonLinksOf(addons[0]), [addons[0], addons[3]])).toEqual(['opt']);
  });

  it('locks mandatory children of allowed addons and ticked options, and effective mandatory children', () => {
    const locks = computePlanAddonLocks({
      allowedAddonIds: ['a'],
      mandatoryAddonIds: ['a'],
      optionKeys: ['custom:cfg'],
      sources,
    });

    expect(locks.allowed.get('b')).toEqual([{ kind: 'addon', addonId: 'a' }]);
    expect(locks.allowed.get('c')).toEqual([
      { kind: 'provisioning', optionKey: 'custom:cfg' },
      { kind: 'addon', addonId: 'b' },
    ]);
    expect(locks.allowed.has('opt')).toBe(false);
    expect(locks.allowed.has('a')).toBe(false);
    expect(locks.mandatory.get('b')).toEqual(['a']);
    expect(locks.mandatory.get('c')).toEqual(['b']);
    expect(locks.mandatory.has('opt')).toBe(false);
  });

  it('releases the locks once the parent is no longer allowed', () => {
    const locks = computePlanAddonLocks({ allowedAddonIds: ['b'], mandatoryAddonIds: [], optionKeys: [], sources });

    expect(locks.allowed.has('b')).toBe(false);
    expect(locks.allowed.get('c')).toEqual([{ kind: 'addon', addonId: 'b' }]);
    expect(locks.mandatory.size).toBe(0);
  });
});
