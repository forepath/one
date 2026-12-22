import type { AddonModuleDetail, AddonResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  childAddonSelectionOf,
  childAddonSelectionPayload,
  emptyChildAddonSelection,
  moduleDeclaredChildAddons,
  toggleChildAddon,
  toggleMandatoryChildAddon,
} from './child-addon-selection';

describe('child addon selection', () => {
  it('unticking include also clears mandatory', () => {
    const selection = { childAddonIds: ['a', 'b'], mandatoryChildAddonIds: ['a'] };

    expect(toggleChildAddon(selection, 'a', false)).toEqual({ childAddonIds: ['b'], mandatoryChildAddonIds: [] });
    expect(toggleChildAddon(selection, 'c', true)).toEqual({
      childAddonIds: ['a', 'b', 'c'],
      mandatoryChildAddonIds: ['a'],
    });
  });

  it('ticking mandatory also includes; unticking mandatory keeps the child', () => {
    const ticked = toggleMandatoryChildAddon(emptyChildAddonSelection(), 'a', true);

    expect(ticked).toEqual({ childAddonIds: ['a'], mandatoryChildAddonIds: ['a'] });
    expect(toggleMandatoryChildAddon(ticked, 'a', false)).toEqual({ childAddonIds: ['a'], mandatoryChildAddonIds: [] });
  });

  it('leaves declared children out of the payload and keeps mandatory a subset', () => {
    expect(
      childAddonSelectionPayload({ childAddonIds: ['a', 'd', 'a'], mandatoryChildAddonIds: ['d', 'x', 'a'] }, [
        { addonId: 'd', mandatory: true, declared: true },
      ]),
    ).toEqual({ childAddonIds: ['a'], mandatoryChildAddonIds: ['a'] });
  });

  it('reads the admin-managed selection of a loaded parent without its declared children', () => {
    expect(
      childAddonSelectionOf({
        childAddonIds: ['a', 'd'],
        mandatoryChildAddonIds: ['d'],
        declaredChildAddons: [{ addonId: 'd', mandatory: true, declared: true }],
      }),
    ).toEqual({ childAddonIds: ['a'], mandatoryChildAddonIds: [] });
    expect(childAddonSelectionOf({})).toEqual(emptyChildAddonSelection());
  });

  it('maps module-declared child keys to catalog addon ids, skipping unknown keys', () => {
    const module = {
      key: 'stack',
      displayName: 'Stack',
      meters: [],
      childAddons: [
        { addonKey: 'backup', mandatory: true },
        { addonKey: 'missing', mandatory: false },
        { addonKey: 'monitoring', mandatory: false },
      ],
    } as AddonModuleDetail;
    const addons = [
      { id: 'id-backup', key: 'backup' },
      { id: 'id-monitoring', key: 'monitoring' },
    ] as AddonResponse[];

    expect(moduleDeclaredChildAddons(module, addons)).toEqual([
      { addonId: 'id-backup', mandatory: true, declared: true },
      { addonId: 'id-monitoring', mandatory: false, declared: true },
    ]);
    expect(moduleDeclaredChildAddons(undefined, addons)).toEqual([]);
  });

  it('maps required modules to the integrated active catalog add-on of the module as dependency', () => {
    const module = {
      key: 'interconnect',
      displayName: 'Interconnect',
      meters: [],
      requiredModules: [{ moduleKey: 'network-manager' }, { moduleKey: 'missing' }],
    } as AddonModuleDetail;
    const addons = [
      {
        id: 'id-nm-custom',
        key: 'nm-custom',
        implementationType: 'module',
        moduleKey: 'network-manager',
        isActive: true,
      },
      {
        id: 'id-nm',
        key: 'network-manager',
        implementationType: 'module',
        moduleKey: 'network-manager',
        isActive: true,
        integrated: true,
      },
      {
        id: 'id-nm-old',
        key: 'nm-old',
        implementationType: 'module',
        moduleKey: 'network-manager',
        isActive: false,
        integrated: true,
      },
    ] as AddonResponse[];

    expect(moduleDeclaredChildAddons(module, addons)).toEqual([
      { addonId: 'id-nm', mandatory: true, declared: true, dependency: true },
    ]);
  });
});
