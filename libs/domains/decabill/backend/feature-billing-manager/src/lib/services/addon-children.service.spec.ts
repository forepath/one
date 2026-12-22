import { BadRequestException } from '@nestjs/common';

import type { AddonEntity } from '../entities/addon.entity';
import type { ScriptEntity } from '../entities/script.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';

import { AddonChildrenService, REQUIRED_BY_PLAN, REQUIRED_BY_PROVISIONING } from './addon-children.service';
import { AddonModuleRegistryService } from './addon-module-registry.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ScriptModuleRegistryService } from './script-module-registry.service';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const D = '00000000-0000-4000-8000-00000000000d';
const CM = '00000000-0000-4000-8000-0000000000cc';
const CONFIG = '00000000-0000-4000-8000-0000000000f1';

function addon(id: string, overrides: Partial<AddonEntity> = {}): AddonEntity {
  return {
    id,
    key: `key-${id.slice(-2)}`,
    name: `Addon ${id.slice(-2)}`,
    implementationType: 'script',
    isActive: true,
    childAddonIds: [],
    mandatoryChildAddonIds: [],
    compatibleProviders: [],
    ...overrides,
  } as AddonEntity;
}

describe('AddonChildrenService', () => {
  let addons: Map<string, AddonEntity>;
  let configs: Map<string, ScriptEntity>;
  let stackSettings: Map<string, { stackKey: string; childAddonIds: string[]; mandatoryChildAddonIds: string[] }>;
  let addonModules: AddonModuleRegistryService;
  let scriptModules: ScriptModuleRegistryService;
  let stacks: IntegratedStackRegistryService;
  let service: AddonChildrenService;

  beforeEach(() => {
    addons = new Map(
      [
        addon(A, { childAddonIds: [B, C], mandatoryChildAddonIds: [B] }),
        addon(B, { childAddonIds: [D], mandatoryChildAddonIds: [D] }),
        addon(C),
        addon(D),
        addon(CM, { key: 'container-manager', implementationType: 'module', moduleKey: 'container-manager' }),
      ].map((row) => [row.id, row]),
    );
    configs = new Map([
      [
        CONFIG,
        {
          id: CONFIG,
          key: 'custom-app',
          isActive: true,
          childAddonIds: [C],
          mandatoryChildAddonIds: [C],
        } as ScriptEntity,
      ],
    ]);
    stackSettings = new Map();
    addonModules = new AddonModuleRegistryService();
    scriptModules = new ScriptModuleRegistryService();
    stacks = new IntegratedStackRegistryService();
    stacks.register({ key: 'agenstra-controller', displayName: 'Agenstra Controller', legacyKeys: ['controller'] });

    const addonsRepository = {
      findByIds: jest.fn(async (ids: string[]) => ids.map((id) => addons.get(id)).filter(Boolean)),
      findByKey: jest.fn(async (key: string) => [...addons.values()].find((row) => row.key === key) ?? null),
      findByModuleKey: jest.fn(async (moduleKey: string) =>
        [...addons.values()].filter((row) => row.implementationType === 'module' && row.moduleKey === moduleKey),
      ),
      findParentsOfChildAddon: jest.fn(async (id: string) =>
        [...addons.values()].filter((row) => row.childAddonIds.includes(id)),
      ),
    };
    // Integrated scripts (one row per stack) are kept in `stackSettings` by stack key.
    const integratedRow = (row: { stackKey: string; childAddonIds: string[]; mandatoryChildAddonIds: string[] }) => ({
      id: `script-${row.stackKey}`,
      key: row.stackKey,
      moduleKey: row.stackKey,
      isIntegrated: true,
      provisioningMode: 'module',
      childAddonIds: row.childAddonIds,
      mandatoryChildAddonIds: row.mandatoryChildAddonIds,
    });
    const scriptsRepository = {
      findById: jest.fn(async (id: string) => configs.get(id) ?? null),
      findParentsOfChildAddon: jest.fn(async (id: string) => [
        ...[...configs.values()].filter((row) => row.childAddonIds.includes(id)),
        ...[...stackSettings.values()].filter((row) => row.childAddonIds.includes(id)).map(integratedRow),
      ]),
      findIntegrated: jest.fn(async () => [...stackSettings.values()].map(integratedRow)),
      findByModuleKey: jest.fn(async (key: string) => {
        const row = stackSettings.get(key);

        return row ? [integratedRow(row)] : [];
      }),
      update: jest.fn(async (id: string, lists: { childAddonIds: string[]; mandatoryChildAddonIds: string[] }) => {
        const stackKey = id.replace(/^script-/, '');
        const row = { stackKey, ...lists };

        stackSettings.set(stackKey, row);

        return integratedRow(row);
      }),
    };

    service = new AddonChildrenService(
      addonsRepository as never,
      scriptsRepository as never,
      addonModules,
      scriptModules,
      stacks,
    );
  });

  describe('expandOrderSelection', () => {
    it('adds mandatory children transitively and allows them implicitly', async () => {
      const result = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A] },
        requestedAddonIds: [A],
      });

      expect(result.addonIds).toEqual([A, B, D]);
      expect(result.allowedIds.sort()).toEqual([A, B, D].sort());
    });

    it('ignores client attempts to drop a mandatory child', async () => {
      const result = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A, B] },
        requestedAddonIds: [A],
      });

      expect(result.addonIds).toContain(B);
    });

    it('includes an optional child only when the plan allows it', async () => {
      const allowed = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A, C] },
        requestedAddonIds: [A, C],
      });
      const notAllowed = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A] },
        requestedAddonIds: [A, C],
      });

      expect(allowed.addonIds).toEqual([A, B, D, C]);
      // Not allowed: left as plain request so the caller's allowed check rejects it.
      expect(notAllowed.allowedIds).not.toContain(C);
    });

    it('adds plan-mandatory addons with their children', async () => {
      const result = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A], mandatoryAddonIds: [A] },
        requestedAddonIds: [],
      });

      expect(result.addonIds).toEqual([A, B, D]);
      expect(result.requiredBy[A]).toEqual([REQUIRED_BY_PLAN]);
    });

    it('adds mandatory children of the chosen script', async () => {
      const result = await service.expandOrderSelection({
        providerConfigDefaults: {},
        requestedAddonIds: [],
        selection: { service: 'custom', scriptId: CONFIG },
      });

      expect(result.addonIds).toEqual([C]);
      expect(result.requiredBy[C]).toEqual([REQUIRED_BY_PROVISIONING]);
      expect(result.allowedIds).toEqual([C]);
    });

    it('adds mandatory children of an integrated stack from tenant settings', async () => {
      stackSettings.set('agenstra-controller', {
        stackKey: 'agenstra-controller',
        childAddonIds: [CM],
        mandatoryChildAddonIds: [CM],
      });

      const result = await service.expandOrderSelection({
        providerConfigDefaults: {},
        requestedAddonIds: [],
        selection: { service: 'controller' },
      });

      expect(result.addonIds).toEqual([CM]);
    });

    it('skips child addons when disabled (one-time plans, providers without addons)', async () => {
      const result = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A] },
        requestedAddonIds: [A],
        selection: { service: 'custom', scriptId: CONFIG },
        includeChildren: false,
      });

      expect(result.addonIds).toEqual([A]);
    });

    it('drops inactive children', async () => {
      addons.set(B, addon(B, { isActive: false }));

      const result = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [A] },
        requestedAddonIds: [A],
      });

      expect(result.addonIds).toEqual([A]);
    });
  });

  describe('expandPlanOrderAddons', () => {
    it('resolves the provisioning option from the requested config', async () => {
      const result = await service.expandPlanOrderAddons({
        plan: {
          providerConfigDefaults: { provisioningOptions: [{ type: 'custom', scriptId: CONFIG }] },
          billingIntervalType: BillingIntervalType.MONTH,
        },
        requestedAddonIds: [],
        requestedConfig: {},
        addonsSupported: true,
      });

      expect(result.addonIds).toEqual([C]);
    });

    it('skips children on one-time plans', async () => {
      const result = await service.expandPlanOrderAddons({
        plan: {
          providerConfigDefaults: { provisioningOptions: [{ type: 'custom', scriptId: CONFIG }] },
          billingIntervalType: BillingIntervalType.ONCE,
        },
        requestedAddonIds: [],
        requestedConfig: {},
        addonsSupported: true,
      });

      expect(result.addonIds).toEqual([]);
    });

    it('tolerates an invalid provisioning choice (rejected later by the provisioning resolver)', async () => {
      const result = await service.expandPlanOrderAddons({
        plan: { providerConfigDefaults: { allowedAddonIds: [A] }, billingIntervalType: BillingIntervalType.MONTH },
        requestedAddonIds: [A],
        requestedConfig: { provisioningOptionKey: 'custom:not-offered' },
        addonsSupported: true,
      });

      expect(result.addonIds).toEqual([A, B, D]);
    });
  });

  describe('module-declared children', () => {
    it('merges declared children of an addon module (resolved by key) with stored ones', async () => {
      addonModules.register({
        key: 'container-manager',
        displayName: 'Container Manager',
        childAddons: [{ addonKey: 'key-0c', mandatory: true }, { addonKey: 'unknown' }],
        provision: async () => undefined,
        teardown: async () => undefined,
      });

      expect(await service.childLinksForAddon(addons.get(CM)!)).toEqual([
        { addonId: C, mandatory: true, declared: true },
      ]);
    });

    it('merges declared children of a script module', async () => {
      scriptModules.register({ key: 'custom-app', displayName: 'Custom', childAddons: [{ addonKey: 'key-0d' }] });

      expect(await service.childLinksForScript(configs.get(CONFIG)!)).toEqual([
        { addonId: C, mandatory: true },
        { addonId: D, mandatory: false, declared: true },
      ]);
    });

    it('uses only the declaration of an external stack and makes it read-only', async () => {
      stacks.register(
        { key: 'external-stack', displayName: 'External', childAddons: [{ addonKey: 'key-0d', mandatory: true }] },
        { external: true },
      );
      stackSettings.set('external-stack', {
        stackKey: 'external-stack',
        childAddonIds: [C],
        mandatoryChildAddonIds: [],
      });

      expect(service.isIntegratedStackEditable('external-stack')).toBe(false);
      expect(await service.childLinksForIntegratedStack('external-stack')).toEqual([
        { addonId: D, mandatory: true, declared: true },
      ]);
      await expect(service.updateIntegratedStackChildAddons('external-stack', [C], [])).rejects.toThrow(
        BadRequestException,
      );
    });

    it('keeps external stacks without a declaration editable', async () => {
      stacks.register({ key: 'tab-only', displayName: 'Tab only' }, { external: true });

      expect(service.isIntegratedStackEditable('tab-only')).toBe(true);
    });

    it('lists stacks with their settings and editability', async () => {
      stackSettings.set('agenstra-controller', {
        stackKey: 'agenstra-controller',
        childAddonIds: [CM],
        mandatoryChildAddonIds: [CM],
      });

      expect(await service.listIntegratedStacks()).toEqual([
        {
          key: 'agenstra-controller',
          displayName: 'Agenstra Controller',
          external: false,
          editable: true,
          childAddonIds: [CM],
          mandatoryChildAddonIds: [CM],
          declaredChildAddons: [],
          compatibleOsImages: [],
        },
      ]);
    });
  });

  describe('updateIntegratedStackChildAddons', () => {
    it('stores validated lists on the integrated script of a registered stack', async () => {
      stackSettings.set('agenstra-controller', {
        stackKey: 'agenstra-controller',
        childAddonIds: [],
        mandatoryChildAddonIds: [],
      });

      const view = await service.updateIntegratedStackChildAddons('agenstra-controller', [CM], [CM]);

      expect(view.childAddonIds).toEqual([CM]);
      expect(view.mandatoryChildAddonIds).toEqual([CM]);
    });

    it('rejects unknown stacks', async () => {
      await expect(service.updateIntegratedStackChildAddons('nope', [], [])).rejects.toThrow(BadRequestException);
    });

    it('rejects stacks whose integrated script was not registered yet', async () => {
      await expect(service.updateIntegratedStackChildAddons('agenstra-controller', [CM], [])).rejects.toThrow(
        'has no integrated script yet',
      );
    });
  });

  describe('validateChildAddonLists', () => {
    it('rejects a cycle through the edited addon', async () => {
      // D -> A would close A -> B -> D -> A.
      await expect(service.validateChildAddonLists(D, [A], [])).rejects.toThrow(/cycle/);
    });

    it('rejects including the addon itself', async () => {
      await expect(service.validateChildAddonLists(A, [A], [])).rejects.toThrow(/itself/);
    });

    it('rejects unknown (e.g. other tenant) and inactive children', async () => {
      await expect(service.validateChildAddonLists(null, ['00000000-0000-4000-8000-000000000999'], [])).rejects.toThrow(
        /not found/,
      );
      addons.set(C, addon(C, { isActive: false }));
      await expect(service.validateChildAddonLists(null, [C], [])).rejects.toThrow(/not active/);
    });

    it('rejects mandatory ids that are not children', async () => {
      await expect(service.validateChildAddonLists(null, [C], [D])).rejects.toThrow(/subset/);
    });

    it('rejects a cycle through an inactive parent', async () => {
      // D -> C -> A (inactive) -> B -> D: inactive addons still count for cycles.
      addons.set(A, addon(A, { childAddonIds: [B], mandatoryChildAddonIds: [B], isActive: false }));
      addons.set(C, addon(C, { childAddonIds: [A] }));

      await expect(service.validateChildAddonLists(D, [C], [])).rejects.toThrow(/cycle/);
    });

    it('returns normalized lists', async () => {
      expect(await service.validateChildAddonLists(null, [C, C, D], [D])).toEqual({
        childAddonIds: [C, D],
        mandatoryChildAddonIds: [D],
      });
    });
  });

  describe('assertNotReferencedAsChild', () => {
    it('blocks addons referenced by an addon, script or stack', async () => {
      await expect(service.assertNotReferencedAsChild(B)).rejects.toThrow(/addon "key-0a"/);
      await expect(service.assertNotReferencedAsChild(C)).rejects.toThrow(/script "custom-app"/);
      stackSettings.set('agenstra-controller', {
        stackKey: 'agenstra-controller',
        childAddonIds: [CM],
        mandatoryChildAddonIds: [],
      });
      await expect(service.assertNotReferencedAsChild(CM)).rejects.toThrow(/integrated stack/);
    });

    it('allows unreferenced addons', async () => {
      await expect(service.assertNotReferencedAsChild(A)).resolves.toBeUndefined();
    });
  });

  describe('reconcilePlanDefaults', () => {
    it('adds mandatory children of allowed addons and provisioning options to the allowed list', async () => {
      const result = await service.reconcilePlanDefaults({
        allowedAddonIds: [A],
        provisioningOptions: [{ type: 'custom', scriptId: CONFIG }],
      });

      expect((result['allowedAddonIds'] as string[]).sort()).toEqual([A, B, C, D].sort());
    });

    it('does not force optional children or plan-mandatory flags', async () => {
      const result = await service.reconcilePlanDefaults({ allowedAddonIds: [A] });

      expect(result['allowedAddonIds']).not.toContain(C);
      expect(result['mandatoryAddonIds']).toBeUndefined();
    });

    it('leaves plans without addons untouched', async () => {
      const defaults = { provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }] };

      expect(await service.reconcilePlanDefaults(defaults)).toBe(defaults);
    });
  });

  describe('required modules (dependency links)', () => {
    const IC = '00000000-0000-4000-8000-0000000000e1';
    const NM = '00000000-0000-4000-8000-0000000000e2';
    const NM_CUSTOM = '00000000-0000-4000-8000-0000000000e3';

    beforeEach(() => {
      addons.set(NM_CUSTOM, addon(NM_CUSTOM, { implementationType: 'module', moduleKey: 'network-manager' }));
      addons.set(
        NM,
        addon(NM, { implementationType: 'module', moduleKey: 'network-manager', isIntegrated: true } as never),
      );
      addons.set(IC, addon(IC, { implementationType: 'module', moduleKey: 'interconnect' }));
      addonModules.register({
        key: 'interconnect',
        displayName: 'Interconnect',
        requiredModules: [{ moduleKey: 'network-manager' }, { moduleKey: 'interconnect' }, { moduleKey: ' ' }],
        provision: async () => undefined,
        teardown: async () => undefined,
      });
    });

    it('resolves required modules to the integrated catalog add-on as locked dependency links', async () => {
      expect(await service.declaredChildLinksForAddon(addons.get(IC) as AddonEntity)).toEqual([
        { addonId: NM, mandatory: true, declared: true, dependency: true },
      ]);
    });

    it('falls back to another active catalog add-on of the module and skips modules without one', async () => {
      addons.delete(NM);
      expect(await service.resolveRequiredModuleLinks([{ moduleKey: 'network-manager' }], 'interconnect')).toEqual([
        { addonId: NM_CUSTOM, mandatory: true, declared: true, dependency: true },
      ]);
      expect(await service.resolveRequiredModuleLinks([{ moduleKey: 'missing' }], 'interconnect')).toEqual([]);
    });

    it('selects the required module at order time and allows it implicitly', async () => {
      const result = await service.expandOrderSelection({
        providerConfigDefaults: { allowedAddonIds: [IC] },
        requestedAddonIds: [IC],
      });

      expect(result.addonIds).toEqual([IC, NM]);
      expect(result.impliedIds).toEqual([NM]);
      expect(result.requiredBy[NM]).toEqual([IC]);
    });

    it('makes required modules allowed on plan save', async () => {
      const result = await service.reconcilePlanDefaults({ allowedAddonIds: [IC] });

      expect(result['allowedAddonIds']).toEqual([IC, NM]);
    });
  });
});
