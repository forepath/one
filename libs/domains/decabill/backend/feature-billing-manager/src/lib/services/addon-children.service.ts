import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { AddonEntity } from '../entities/addon.entity';
import { ScriptEntity } from '../entities/script.entity';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ScriptsRepository } from '../repositories/scripts.repository';
import {
  childAddonLinksFromLists,
  describeChildAddonGraphError,
  expandAddonSelection,
  findChildAddonGraphError,
  MAX_CHILD_ADDON_DEPTH,
  mergeChildAddonLinks,
  normalizeChildAddonLists,
  normalizeDeclaredChildAddons,
  type AddonSelectionRoot,
  type ChildAddonLink,
  type ChildAddonLists,
  type DeclaredChildAddon,
  type ExpandedAddonSelection,
} from '../utils/addon-children.utils';
import { normalizeRequiredModuleKeys } from '../utils/addon-runtime-guard.utils';
import { normalizeOsImagePatterns } from '../utils/os-image.utils';
import {
  parsePlanAllowedAddonIds,
  parsePlanMandatoryAddonIds,
  withPlanAllowedAddonIds,
} from '../utils/plan-addons.utils';
import {
  NO_PROVISIONING_OPTION_KEY,
  resolveOrderProvisioningSelection,
  resolvePlanProvisioningOptions,
  type PlanProvisioningOption,
  type ResolvedOrderProvisioningSelection,
} from '../utils/scripts/plan-provisioning-options.utils';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ScriptModuleRegistryService } from './script-module-registry.service';

/** Root label for addons required by the plan's mandatory list. */
export const REQUIRED_BY_PLAN = 'plan';
/** Root label for addons required by the chosen provisioning option. */
export const REQUIRED_BY_PROVISIONING = 'provisioning';

/** Synchronous child lookup over a preloaded part of the addon graph. */
export type ChildAddonResolver = (addonId: string) => ChildAddonLink[];

export interface IntegratedStackChildAddonsView {
  key: string;
  displayName: string;
  /** Loaded from DYNAMIC_INTEGRATED_STACK_MODULES. */
  external: boolean;
  /** False when an external stack declares its children in code (read-only). */
  editable: boolean;
  childAddonIds: string[];
  mandatoryChildAddonIds: string[];
  declaredChildAddons: ChildAddonLink[];
  /** OS images the stack declares compatibility with (code-declared, read-only). Empty = every image. */
  compatibleOsImages: string[];
}

/**
 * Child addons of catalog addons, scripts and integrated stacks: stored lists plus children declared by
 * code modules (resolved by addon key per tenant). Expands order selections server-authoritatively and validates
 * child graphs (no cycles, bounded depth, tenant-local active addons).
 */
@Injectable()
export class AddonChildrenService {
  private readonly logger = new Logger(AddonChildrenService.name);

  constructor(
    private readonly addonsRepository: AddonsRepository,
    private readonly scriptsRepository: ScriptsRepository,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly scriptModuleRegistry: ScriptModuleRegistryService,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
  ) {}

  /** Resolves module-declared children (addon keys) to active tenant addons; unknown keys are skipped. */
  async resolveDeclaredChildAddons(
    declared: DeclaredChildAddon[] | undefined,
    source: string,
  ): Promise<ChildAddonLink[]> {
    const normalized = normalizeDeclaredChildAddons(declared);
    const links: ChildAddonLink[] = [];

    for (const entry of normalized) {
      const addon = await this.addonsRepository.findByKey(entry.addonKey);

      if (!addon || !addon.isActive) {
        this.logger.warn(`${source} declares child addon "${entry.addonKey}" which is not an active catalog addon`);
        continue;
      }

      links.push({ addonId: addon.id, mandatory: entry.mandatory === true, declared: true });
    }

    return links;
  }

  async declaredChildLinksForAddon(
    addon: Pick<AddonEntity, 'implementationType' | 'moduleKey'>,
  ): Promise<ChildAddonLink[]> {
    if (addon.implementationType !== 'module' || !addon.moduleKey) {
      return [];
    }

    const module = this.addonModuleRegistry.get(addon.moduleKey);
    const declared = module?.childAddons?.length
      ? await this.resolveDeclaredChildAddons(module.childAddons, `Addon module "${addon.moduleKey}"`)
      : [];
    const dependencies = module ? await this.resolveRequiredModuleLinks(module.requiredModules, module.key) : [];

    return dependencies.length > 0 ? mergeChildAddonLinks(declared, dependencies) : declared;
  }

  /**
   * Required modules of a module (`requiredModules`, by module key) as dependency links: the tenant's active catalog
   * add-on of each module, the integrated one first. Modules without an active catalog add-on are skipped (the
   * runtime guard then refuses the dependent).
   */
  async resolveRequiredModuleLinks(
    requiredModules: readonly { moduleKey: string }[] | undefined,
    ownModuleKey: string,
  ): Promise<ChildAddonLink[]> {
    const links: ChildAddonLink[] = [];

    for (const moduleKey of normalizeRequiredModuleKeys(requiredModules, ownModuleKey)) {
      const candidates = (await this.addonsRepository.findByModuleKey(moduleKey)).filter((row) => row.isActive);
      const addon = candidates.find((row) => row.isIntegrated) ?? candidates[0];

      if (!addon) {
        this.logger.warn(
          `Addon module "${ownModuleKey}" requires module "${moduleKey}" which has no active catalog addon`,
        );
        continue;
      }

      links.push({ addonId: addon.id, mandatory: true, declared: true, dependency: true });
    }

    return links;
  }

  async childLinksForAddon(addon: AddonEntity): Promise<ChildAddonLink[]> {
    return mergeChildAddonLinks(
      childAddonLinksFromLists(addon.childAddonIds, addon.mandatoryChildAddonIds),
      await this.declaredChildLinksForAddon(addon),
    ).filter((link) => link.addonId !== addon.id);
  }

  async declaredChildLinksForScript(config: Pick<ScriptEntity, 'key'>): Promise<ChildAddonLink[]> {
    const module = this.scriptModuleRegistry.get(config.key);

    return module?.childAddons?.length
      ? await this.resolveDeclaredChildAddons(module.childAddons, `script module "${config.key}"`)
      : [];
  }

  async childLinksForScript(config: ScriptEntity): Promise<ChildAddonLink[]> {
    return mergeChildAddonLinks(
      childAddonLinksFromLists(config.childAddonIds, config.mandatoryChildAddonIds),
      await this.declaredChildLinksForScript(config),
    );
  }

  /**
   * External stacks that declare children in code are read-only; all other stacks use the child addons of their
   * integrated script (billing_scripts row with provisioning mode `module`).
   */
  isIntegratedStackEditable(stackKey: string): boolean {
    const module = this.integratedStackRegistry.get(stackKey);

    return !(this.integratedStackRegistry.isExternal(stackKey) && (module?.childAddons?.length ?? 0) > 0);
  }

  /** Children an integrated stack declares in code (resolved to active tenant addons). */
  async declaredChildLinksForIntegratedStack(stackKey: string): Promise<ChildAddonLink[]> {
    const module = this.integratedStackRegistry.get(stackKey);

    return module?.childAddons?.length
      ? await this.resolveDeclaredChildAddons(module.childAddons, `Integrated stack "${stackKey}"`)
      : [];
  }

  async childLinksForIntegratedStack(stackKey: string): Promise<ChildAddonLink[]> {
    const module = this.integratedStackRegistry.get(stackKey);
    const declared = module?.childAddons?.length
      ? await this.resolveDeclaredChildAddons(module.childAddons, `Integrated stack "${stackKey}"`)
      : [];

    if (!this.isIntegratedStackEditable(stackKey)) {
      return declared;
    }

    const settings = await this.integratedScriptOf(stackKey);

    return mergeChildAddonLinks(
      settings ? childAddonLinksFromLists(settings.childAddonIds, settings.mandatoryChildAddonIds) : [],
      declared,
    );
  }

  /** The integrated script of a stack in the current tenant (null until the catalog registered it). */
  async integratedScriptOf(stackKey: string): Promise<ScriptEntity | null> {
    const rows = await this.scriptsRepository.findByModuleKey(stackKey);

    return rows.find((row) => row.isIntegrated) ?? null;
  }

  async listIntegratedStacks(): Promise<IntegratedStackChildAddonsView[]> {
    const settingsByKey = new Map(
      (await this.scriptsRepository.findIntegrated())
        .filter((row) => !!row.moduleKey)
        .map((row) => [row.moduleKey as string, row]),
    );
    const views: IntegratedStackChildAddonsView[] = [];

    for (const module of this.integratedStackRegistry.list()) {
      const editable = this.isIntegratedStackEditable(module.key);
      const declared = module.childAddons?.length
        ? await this.resolveDeclaredChildAddons(module.childAddons, `Integrated stack "${module.key}"`)
        : [];
      const settings = editable ? settingsByKey.get(module.key) : undefined;
      const lists = normalizeChildAddonLists(settings?.childAddonIds, settings?.mandatoryChildAddonIds);

      views.push({
        key: module.key,
        displayName: module.displayName,
        external: this.integratedStackRegistry.isExternal(module.key),
        editable,
        childAddonIds: lists.childAddonIds,
        mandatoryChildAddonIds: lists.mandatoryChildAddonIds,
        declaredChildAddons: declared,
        compatibleOsImages: normalizeOsImagePatterns(module.compatibleOsImages),
      });
    }

    return views.sort((a, b) => a.key.localeCompare(b.key));
  }

  async updateIntegratedStackChildAddons(
    stackKey: string,
    childAddonIds: unknown,
    mandatoryChildAddonIds: unknown,
  ): Promise<IntegratedStackChildAddonsView> {
    if (!this.integratedStackRegistry.has(stackKey)) {
      throw new BadRequestException(`Integrated stack "${stackKey}" is not registered`);
    }

    if (!this.isIntegratedStackEditable(stackKey)) {
      throw new BadRequestException(
        `Child addons of integrated stack "${stackKey}" are declared by its module and cannot be edited`,
      );
    }

    const lists = await this.validateChildAddonLists(null, childAddonIds, mandatoryChildAddonIds);
    const script = await this.integratedScriptOf(stackKey);

    if (!script) {
      throw new BadRequestException(`Integrated stack "${stackKey}" has no integrated script yet`);
    }

    await this.scriptsRepository.update(script.id, lists);

    const view = (await this.listIntegratedStacks()).find((entry) => entry.key === stackKey);

    if (!view) {
      throw new BadRequestException(`Integrated stack "${stackKey}" is not registered`);
    }

    return view;
  }

  async childLinksForProvisioningOption(option: PlanProvisioningOption): Promise<ChildAddonLink[]> {
    if (option.type === 'none') {
      return [];
    }

    if (option.type === 'integrated') {
      return await this.childLinksForIntegratedStack(option.service);
    }

    const config = await this.scriptsRepository.findById(option.scriptId);

    return config ? await this.childLinksForScript(config) : [];
  }

  /** Children of a resolved order selection or an item's stored `service` / `scriptId`. */
  async childLinksForSelection(
    selection: { service: string; scriptId?: string } | null | undefined,
  ): Promise<ChildAddonLink[]> {
    if (!selection?.service || selection.service === NO_PROVISIONING_OPTION_KEY) {
      return [];
    }

    if (selection.service === 'custom') {
      return selection.scriptId
        ? await this.childLinksForProvisioningOption({ type: 'custom', scriptId: selection.scriptId })
        : [];
    }

    const stack = this.integratedStackRegistry.resolve(selection.service);

    return await this.childLinksForIntegratedStack(stack?.key ?? selection.service);
  }

  /**
   * Loads the addon graph reachable from `seedIds` (bounded by MAX_CHILD_ADDON_DEPTH) and returns a synchronous
   * child lookup. Inactive children and children of other tenants (not found) are left out.
   * `overrides` replaces the links of given addon ids (validation of unsaved lists).
   */
  async buildChildResolver(
    seedIds: Iterable<string>,
    overrides?: Map<string, ChildAddonLink[]>,
  ): Promise<{ childrenOf: ChildAddonResolver; rawChildrenOf: ChildAddonResolver; addons: Map<string, AddonEntity> }> {
    const addons = new Map<string, AddonEntity>();
    const links = new Map<string, ChildAddonLink[]>(overrides ?? []);
    let frontier = [...new Set(seedIds)];

    for (let depth = 0; depth <= MAX_CHILD_ADDON_DEPTH + 1 && frontier.length > 0; depth++) {
      const toLoad = frontier.filter((id) => !addons.has(id));
      const loaded = toLoad.length > 0 ? await this.addonsRepository.findByIds(toLoad) : [];
      const next: string[] = [];

      for (const addon of loaded) {
        addons.set(addon.id, addon);
      }

      for (const id of frontier) {
        if (!links.has(id)) {
          const addon = addons.get(id);

          links.set(id, addon ? await this.childLinksForAddon(addon) : []);
        }

        for (const link of links.get(id) ?? []) {
          if (!addons.has(link.addonId) && !next.includes(link.addonId)) {
            next.push(link.addonId);
          }
        }
      }

      frontier = next;
    }

    const childrenOf: ChildAddonResolver = (addonId) =>
      (links.get(addonId) ?? []).filter((link) => addons.get(link.addonId)?.isActive === true);
    // Unfiltered links (inactive children included) for graph validation.
    const rawChildrenOf: ChildAddonResolver = (addonId) => links.get(addonId) ?? [];

    return { childrenOf, rawChildrenOf, addons };
  }

  /**
   * Server-authoritative order selection: plan-mandatory addons, mandatory children of the chosen provisioning
   * option and of every selected addon (transitively) are always included; optional children only when requested
   * and allowed by the plan. `allowedIds` = plan allowed + implied mandatory children.
   */
  async expandOrderSelection(params: {
    providerConfigDefaults: Record<string, unknown> | undefined;
    requestedAddonIds: string[] | undefined;
    selection?: { service: string; scriptId?: string } | null;
    /** False for plans/providers without addon support (one-time plans, providers without supportsAddons). */
    includeChildren?: boolean;
  }): Promise<ExpandedAddonSelection & { allowedIds: string[] }> {
    const allowed = parsePlanAllowedAddonIds(params.providerConfigDefaults);
    const allowedSet = new Set(allowed);
    const planMandatory = parsePlanMandatoryAddonIds(params.providerConfigDefaults).filter((id) => allowedSet.has(id));
    const requested = [...new Set((params.requestedAddonIds ?? []).filter((id) => typeof id === 'string' && id))];
    const requestedSet = new Set(requested);
    const includeChildren = params.includeChildren !== false;
    const provisioningLinks = includeChildren ? await this.childLinksForSelection(params.selection) : [];
    const roots: AddonSelectionRoot[] = [
      ...provisioningLinks
        .filter((link) => link.mandatory || (requestedSet.has(link.addonId) && allowedSet.has(link.addonId)))
        .map((link) => ({
          addonId: link.addonId,
          mandatory: link.mandatory,
          ...(link.mandatory ? { requiredBy: REQUIRED_BY_PROVISIONING } : {}),
        })),
      ...planMandatory.map((addonId) => ({ addonId, mandatory: true, requiredBy: REQUIRED_BY_PLAN })),
      ...requested.map((addonId) => ({ addonId, mandatory: false })),
    ];

    if (!includeChildren) {
      const ids = [...new Set(roots.map((root) => root.addonId))];

      return { addonIds: ids, impliedIds: [], requiredBy: {}, allowedIds: allowed };
    }

    const { childrenOf, addons } = await this.buildChildResolver(roots.map((root) => root.addonId));
    // Provisioning children that are not active catalog addons of this tenant are skipped (like declared keys).
    const activeRoots = roots.filter(
      (root) => root.requiredBy !== REQUIRED_BY_PROVISIONING || addons.get(root.addonId)?.isActive === true,
    );
    const expanded = expandAddonSelection({
      roots: activeRoots,
      requestedIds: requested,
      allowedIds: allowed,
      childrenOf,
    });

    return { ...expanded, allowedIds: [...allowed, ...expanded.impliedIds] };
  }

  /**
   * Order-time expansion for a plan: resolves the requested provisioning option leniently (invalid choices are
   * rejected later by the provisioning resolver) and skips child addons on one-time plans and providers without
   * addon support, so such orders behave as before.
   */
  async expandPlanOrderAddons(params: {
    plan: Pick<ServicePlanEntity, 'providerConfigDefaults' | 'billingIntervalType'>;
    requestedAddonIds: string[] | undefined;
    requestedConfig: Record<string, unknown> | undefined;
    addonsSupported: boolean;
  }): Promise<ExpandedAddonSelection & { allowedIds: string[] }> {
    let selection: ResolvedOrderProvisioningSelection | null = null;

    try {
      selection = resolveOrderProvisioningSelection(params.plan.providerConfigDefaults, params.requestedConfig);
    } catch {
      selection = null;
    }

    return await this.expandOrderSelection({
      providerConfigDefaults: params.plan.providerConfigDefaults,
      requestedAddonIds: params.requestedAddonIds,
      selection,
      includeChildren: params.addonsSupported && params.plan.billingIntervalType !== BillingIntervalType.ONCE,
    });
  }

  /**
   * Normalizes and validates child lists for a parent: ids must be active addons of the tenant, the parent addon
   * must not be reachable from its children and nesting is bounded.
   */
  async validateChildAddonLists(
    parentAddonId: string | null,
    childAddonIds: unknown,
    mandatoryChildAddonIds: unknown,
  ): Promise<ChildAddonLists> {
    if (childAddonIds !== undefined && childAddonIds !== null && !Array.isArray(childAddonIds)) {
      throw new BadRequestException('childAddonIds must be an array');
    }

    const lists = normalizeChildAddonLists(childAddonIds, mandatoryChildAddonIds);
    const rawMandatory = normalizeChildAddonLists(mandatoryChildAddonIds, mandatoryChildAddonIds).childAddonIds;

    if (rawMandatory.length !== lists.mandatoryChildAddonIds.length) {
      throw new BadRequestException('mandatoryChildAddonIds must be a subset of childAddonIds');
    }

    if (lists.childAddonIds.length === 0) {
      return lists;
    }

    const children = await this.addonsRepository.findByIds(lists.childAddonIds);

    if (children.length !== lists.childAddonIds.length) {
      throw new BadRequestException('One or more child addons were not found');
    }

    for (const child of children) {
      if (!child.isActive) {
        throw new BadRequestException(`Child addon "${child.key}" is not active`);
      }
    }

    const overrides = new Map<string, ChildAddonLink[]>();

    if (parentAddonId) {
      overrides.set(parentAddonId, childAddonLinksFromLists(lists.childAddonIds, lists.mandatoryChildAddonIds));
    }

    const { rawChildrenOf } = await this.buildChildResolver(lists.childAddonIds, overrides);
    const error = findChildAddonGraphError(parentAddonId, lists.childAddonIds, (id) =>
      rawChildrenOf(id).map((link) => link.addonId),
    );

    if (error) {
      throw new BadRequestException(describeChildAddonGraphError(error));
    }

    return lists;
  }

  /** Blocks deleting/deactivating an addon while an addon, script or stack lists it as a child. */
  async assertNotReferencedAsChild(addonId: string): Promise<void> {
    const parentAddons = await this.addonsRepository.findParentsOfChildAddon(addonId);
    // Integrated scripts (stacks) are script rows, so this covers integrated stacks too.
    const parentConfigs = await this.scriptsRepository.findParentsOfChildAddon(addonId);
    const references = [
      ...parentAddons.filter((row) => row.id !== addonId).map((row) => `addon "${row.key}"`),
      ...parentConfigs.map((row) =>
        row.isIntegrated ? `integrated stack "${row.moduleKey ?? row.key}"` : `script "${row.key}"`,
      ),
    ];

    if (references.length > 0) {
      throw new BadRequestException(
        `Addon is included as child addon by ${references.slice(0, 5).join(', ')}${references.length > 5 ? '…' : ''}`,
      );
    }
  }

  /**
   * Plan save: mandatory children (transitively) of allowed addons and of every provisioning option become allowed,
   * so plan validation (provider support, compatibility, one-time plans) covers them.
   */
  async reconcilePlanDefaults(providerConfigDefaults: Record<string, unknown>): Promise<Record<string, unknown>> {
    const allowed = parsePlanAllowedAddonIds(providerConfigDefaults);
    const provisioningRoots: string[] = [];

    for (const option of resolvePlanProvisioningOptions(providerConfigDefaults)) {
      for (const link of await this.childLinksForProvisioningOption(option)) {
        if (link.mandatory) {
          provisioningRoots.push(link.addonId);
        }
      }
    }

    if (allowed.length === 0 && provisioningRoots.length === 0) {
      return providerConfigDefaults;
    }

    const { childrenOf } = await this.buildChildResolver([...allowed, ...provisioningRoots]);
    const expanded = expandAddonSelection({
      roots: [
        ...provisioningRoots.map((addonId) => ({ addonId, mandatory: true, requiredBy: REQUIRED_BY_PROVISIONING })),
        ...allowed.map((addonId) => ({ addonId, mandatory: false })),
      ],
      requestedIds: [],
      allowedIds: allowed,
      childrenOf,
    });
    const additions = expanded.addonIds.filter((id) => !allowed.includes(id));

    return additions.length > 0
      ? withPlanAllowedAddonIds(providerConfigDefaults, [...allowed, ...additions])
      : providerConfigDefaults;
  }
}
