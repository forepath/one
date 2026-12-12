import {
  MAX_CHILD_ADDON_DEPTH,
  type AddonResponse,
  type ChildAddonLink,
  type CloudInitConfigResponse,
  type IntegratedStackChildAddons,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Catalog data the plan editor resolves child addons from. */
export interface PlanChildAddonSources {
  addons: AddonResponse[];
  cloudInitConfigs: CloudInitConfigResponse[];
  integratedStacks: IntegratedStackChildAddons[];
}

/** What locks an addon as allowed on a plan: a ticked parent addon or a ticked provisioning option. */
export type PlanAddonLockSource = { kind: 'addon'; addonId: string } | { kind: 'provisioning'; optionKey: string };

export interface PlanAddonLocks {
  /** Addons that must stay allowed while their parent (addon or provisioning option) is ticked. */
  allowed: Map<string, PlanAddonLockSource[]>;
  /** Addons that are effectively mandatory because a plan-mandatory parent requires them (parent addon ids). */
  mandatory: Map<string, string[]>;
}

interface ChildAddonHolder {
  childAddonIds?: string[];
  mandatoryChildAddonIds?: string[];
  declaredChildAddons?: ChildAddonLink[];
}

/** Stored children (mandatory when listed in mandatoryChildAddonIds) plus children declared by code modules. */
export function childAddonLinksOf(holder: ChildAddonHolder | null | undefined): ChildAddonLink[] {
  if (!holder) {
    return [];
  }

  const mandatory = new Set(holder.mandatoryChildAddonIds ?? []);
  const links = new Map<string, ChildAddonLink>();

  for (const addonId of holder.childAddonIds ?? []) {
    links.set(addonId, { addonId, mandatory: mandatory.has(addonId) });
  }

  for (const link of holder.declaredChildAddons ?? []) {
    const existing = links.get(link.addonId);

    links.set(link.addonId, {
      addonId: link.addonId,
      mandatory: link.mandatory || existing?.mandatory === true,
      declared: true,
    });
  }

  return [...links.values()];
}

/** Children of a plan provisioning option (`custom:<cloudInitConfigId>` or `integrated:<stack key>`). */
export function provisioningOptionChildLinks(optionKey: string, sources: PlanChildAddonSources): ChildAddonLink[] {
  if (optionKey.startsWith('custom:')) {
    const configId = optionKey.slice('custom:'.length).trim();

    return childAddonLinksOf(sources.cloudInitConfigs.find((config) => config.id === configId));
  }

  if (optionKey.startsWith('integrated:')) {
    const stackKey = optionKey.slice('integrated:'.length).trim();

    return childAddonLinksOf(sources.integratedStacks.find((stack) => stack.key === stackKey));
  }

  return [];
}

/** All children (mandatory and optional) reachable from the given links, transitively, depth-limited. */
export function childAddonClosure(rootLinks: ChildAddonLink[], addons: AddonResponse[]): string[] {
  const byId = new Map(addons.map((addon) => [addon.id, addon]));
  const result: string[] = [];
  const seen = new Set<string>();
  const visit = (links: ChildAddonLink[], depth: number): void => {
    for (const link of links) {
      if (seen.has(link.addonId) || !byId.has(link.addonId)) {
        continue;
      }

      seen.add(link.addonId);
      result.push(link.addonId);

      if (depth + 1 < MAX_CHILD_ADDON_DEPTH) {
        visit(childAddonLinksOf(byId.get(link.addonId)), depth + 1);
      }
    }
  };

  visit(rootLinks, 0);

  return result;
}

/**
 * Locks of the plan's addon checkboxes: mandatory children of allowed addons and of ticked provisioning options stay
 * allowed; mandatory children of plan-mandatory addons are effectively mandatory. Both transitive.
 */
export function computePlanAddonLocks(params: {
  allowedAddonIds: Iterable<string>;
  mandatoryAddonIds: Iterable<string>;
  optionKeys: Iterable<string>;
  sources: PlanChildAddonSources;
}): PlanAddonLocks {
  const byId = new Map(params.sources.addons.map((addon) => [addon.id, addon]));
  const allowed = new Map<string, PlanAddonLockSource[]>();
  const mandatory = new Map<string, string[]>();
  const addAllowedLock = (addonId: string, source: PlanAddonLockSource): void => {
    allowed.set(addonId, [...(allowed.get(addonId) ?? []), source]);
  };
  // Allowed locks: walk from every allowed addon and ticked option along mandatory links.
  const queue: Array<{ addonId: string; depth: number }> = [];
  const expanded = new Set<string>();

  for (const optionKey of params.optionKeys) {
    for (const link of provisioningOptionChildLinks(optionKey, params.sources)) {
      if (link.mandatory && byId.has(link.addonId)) {
        addAllowedLock(link.addonId, { kind: 'provisioning', optionKey });
        queue.push({ addonId: link.addonId, depth: 1 });
      }
    }
  }

  for (const addonId of params.allowedAddonIds) {
    queue.push({ addonId, depth: 0 });
  }

  for (let index = 0; index < queue.length; index++) {
    const { addonId, depth } = queue[index];

    if (expanded.has(addonId) || depth >= MAX_CHILD_ADDON_DEPTH) {
      continue;
    }

    expanded.add(addonId);

    for (const link of childAddonLinksOf(byId.get(addonId))) {
      if (link.mandatory && link.addonId !== addonId && byId.has(link.addonId)) {
        addAllowedLock(link.addonId, { kind: 'addon', addonId });
        queue.push({ addonId: link.addonId, depth: depth + 1 });
      }
    }
  }

  // Effective mandatory: walk from the plan-mandatory addons along mandatory links.
  const mandatoryQueue: Array<{ addonId: string; depth: number }> = [...params.mandatoryAddonIds].map((addonId) => ({
    addonId,
    depth: 0,
  }));
  const mandatoryExpanded = new Set<string>();

  for (let index = 0; index < mandatoryQueue.length; index++) {
    const { addonId, depth } = mandatoryQueue[index];

    if (mandatoryExpanded.has(addonId) || depth >= MAX_CHILD_ADDON_DEPTH) {
      continue;
    }

    mandatoryExpanded.add(addonId);

    for (const link of childAddonLinksOf(byId.get(addonId))) {
      if (link.mandatory && link.addonId !== addonId && byId.has(link.addonId)) {
        mandatory.set(link.addonId, [...(mandatory.get(link.addonId) ?? []), addonId]);
        mandatoryQueue.push({ addonId: link.addonId, depth: depth + 1 });
      }
    }
  }

  return { allowed, mandatory };
}
