import {
  MAX_CHILD_ADDON_DEPTH,
  type AddonRequirement,
  type ChildAddonLink,
  type ConfigChangeLockedAddon,
  type PlanAddonOptionDto,
} from '@forepath/decabill/frontend/data-access-billing-console';

/**
 * Selected addons of a configuration change that stay required and cannot be unticked: plan-mandatory addons,
 * mandatory children of the provisioning option, mandatory children and required modules of other selected addons
 * and the server's locks (`lockedAddons`: module guards, with their reason). Addons that are not selected are never
 * locked (the change does not add required addons the subscription lacks).
 */
export function configChangeAddonLocks(
  selected: Iterable<string>,
  options: PlanAddonOptionDto[],
  provisioningChildAddons?: ChildAddonLink[],
  lockedAddons?: ConfigChangeLockedAddon[],
): Map<string, AddonRequirement[]> {
  const selectedIds = new Set(selected);
  const locked = new Map<string, AddonRequirement[]>();
  const lock = (addonId: string, requirement: AddonRequirement): void => {
    if (selectedIds.has(addonId)) {
      locked.set(addonId, [...(locked.get(addonId) ?? []), requirement]);
    }
  };

  for (const option of options) {
    if (option.mandatory) {
      lock(option.id, { kind: 'plan' });
    }
  }

  for (const link of provisioningChildAddons ?? []) {
    if (link.mandatory) {
      lock(link.addonId, { kind: 'provisioning' });
    }
  }

  for (const option of options) {
    if (!selectedIds.has(option.id)) {
      continue;
    }

    for (const link of option.childAddons ?? []) {
      if (link.mandatory && link.addonId !== option.id) {
        lock(
          link.addonId,
          link.dependency ? { kind: 'dependency', addonId: option.id } : { kind: 'addon', addonId: option.id },
        );
      }
    }
  }

  // Server locks of the current state: "required by" locks are already covered by the links above while the dependent
  // stays selected; module guard refusals always apply.
  for (const entry of lockedAddons ?? []) {
    if (entry.code !== 'CONFIG_CHANGE_ADDON_REQUIRED') {
      lock(entry.addonId, { kind: 'guard', code: entry.code, reason: entry.reason });
    }
  }

  return locked;
}

/**
 * Selection after ticking an addon: its mandatory children (transitively) and its direct optional children are
 * selected as well, as far as the subscription can add them (`selectable`).
 */
export function addConfigChangeAddon(
  selected: Iterable<string>,
  addonId: string,
  options: PlanAddonOptionDto[],
  selectable: { has(id: string): boolean },
): Set<string> {
  const byId = new Map(options.map((option) => [option.id, option]));
  const next = new Set(selected);
  const visit = (id: string, depth: number, withOptional: boolean): void => {
    next.add(id);

    if (depth >= MAX_CHILD_ADDON_DEPTH) {
      return;
    }

    for (const link of byId.get(id)?.childAddons ?? []) {
      if (next.has(link.addonId) || !selectable.has(link.addonId) || !byId.has(link.addonId)) {
        continue;
      }

      if (link.mandatory) {
        visit(link.addonId, depth + 1, false);
      } else if (withOptional && byId.get(link.addonId)?.onlyAsChild !== true) {
        visit(link.addonId, depth + 1, false);
      }
    }
  };

  visit(addonId, 0, true);

  return next;
}

/**
 * Selection after unticking an addon: its mandatory children (transitively) are unticked too unless something else
 * still requires them (the server cascades removals the same way). Required modules (dependency links) stay ticked.
 */
export function removeConfigChangeAddon(
  selected: Iterable<string>,
  addonId: string,
  options: PlanAddonOptionDto[],
  provisioningChildAddons?: ChildAddonLink[],
): Set<string> {
  const byId = new Map(options.map((option) => [option.id, option]));
  const next = new Set(selected);
  const candidates = new Set<string>();
  const collect = (id: string, depth: number): void => {
    if (depth >= MAX_CHILD_ADDON_DEPTH) {
      return;
    }

    for (const link of byId.get(id)?.childAddons ?? []) {
      if (link.mandatory && !link.dependency && !candidates.has(link.addonId) && link.addonId !== addonId) {
        candidates.add(link.addonId);
        collect(link.addonId, depth + 1);
      }
    }
  };

  next.delete(addonId);
  collect(addonId, 0);

  let changed = true;

  while (changed) {
    changed = false;

    const locks = configChangeAddonLocks(next, options, provisioningChildAddons);

    for (const id of candidates) {
      if (next.has(id) && !locks.has(id)) {
        next.delete(id);
        changed = true;
      }
    }
  }

  return next;
}
