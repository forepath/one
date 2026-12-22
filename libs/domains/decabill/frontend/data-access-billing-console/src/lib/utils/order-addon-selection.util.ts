import type { ChildAddonLink, PlanAddonOptionDto } from '../types/billing.types';

/** Maximum nesting of child addons (mirrors the backend MAX_CHILD_ADDON_DEPTH). */
export const MAX_CHILD_ADDON_DEPTH = 5;

/**
 * Why an addon is locked: required by the plan, the provisioning option, a selected parent addon (mandatory child),
 * a selected addon whose module requires it (`dependency`: never removed together with that addon) or the server
 * (`guard`: config change locks with a display reason).
 */
export type AddonRequirement =
  | { kind: 'plan' }
  | { kind: 'provisioning' }
  | { kind: 'addon'; addonId: string }
  | { kind: 'dependency'; addonId: string }
  | { kind: 'guard'; code: string; reason: string };

/** Requirement on another addon (mandatory child or required module). */
export function isAddonParentRequirement(
  requirement: AddonRequirement,
): requirement is { kind: 'addon' | 'dependency'; addonId: string } {
  return requirement.kind === 'addon' || requirement.kind === 'dependency';
}

function sameRequirement(a: AddonRequirement, b: AddonRequirement): boolean {
  if (a.kind !== b.kind) {
    return false;
  }

  if (isAddonParentRequirement(a) && isAddonParentRequirement(b)) {
    return a.addonId === b.addonId;
  }

  if (a.kind === 'guard' && b.kind === 'guard') {
    return a.code === b.code && a.reason === b.reason;
  }

  return true;
}

export interface OrderAddonSelection {
  /** Selected addon ids: required ones first, then the customer's picks, parents before their children. */
  addonIds: string[];
  /** Addons that cannot be deselected and what requires each of them. */
  locked: Map<string, AddonRequirement[]>;
}

export interface ResolveOrderAddonSelectionInput {
  /** Customer picks (may contain ids that are no longer selectable; they are dropped). */
  selected: Iterable<string>;
  /** Plan addon options (GET service-plans/:id/addons). */
  options: PlanAddonOptionDto[];
  /** Child addons of the selected provisioning option. */
  provisioningChildAddons?: ChildAddonLink[];
  /**
   * Ids just checked by the customer: their optional children are auto-selected once. Leave empty when
   * re-resolving so optional children the customer unticked stay unticked.
   */
  newlyChecked?: Iterable<string>;
}

/**
 * Client mirror of the backend expansion: plan-mandatory addons, mandatory children of the provisioning option and
 * of every selected addon (transitively) are selected and locked; optional children are selected when their parent
 * is newly checked. Options only orderable as children stay selected only while something requires them.
 */
export function resolveOrderAddonSelection(input: ResolveOrderAddonSelectionInput): OrderAddonSelection {
  const byId = new Map(input.options.map((option) => [option.id, option]));
  const selected = new Set(input.selected);
  const newlyChecked = new Set(input.newlyChecked ?? []);
  const result: string[] = [];
  const included = new Set<string>();
  const locked = new Map<string, AddonRequirement[]>();
  const lock = (addonId: string, requirement: AddonRequirement): void => {
    const list = locked.get(addonId) ?? [];

    if (!list.some((entry) => sameRequirement(entry, requirement))) {
      list.push(requirement);
    }

    locked.set(addonId, list);
  };
  const visit = (addonId: string, depth: number): void => {
    if (included.has(addonId) || !byId.has(addonId)) {
      return;
    }

    included.add(addonId);
    result.push(addonId);

    if (depth >= MAX_CHILD_ADDON_DEPTH) {
      return;
    }

    for (const link of byId.get(addonId)?.childAddons ?? []) {
      if (link.mandatory) {
        lock(link.addonId, link.dependency ? { kind: 'dependency', addonId } : { kind: 'addon', addonId });
        visit(link.addonId, depth + 1);
      } else if (newlyChecked.has(addonId) || selected.has(link.addonId)) {
        if (byId.get(link.addonId)?.onlyAsChild !== true) {
          visit(link.addonId, depth + 1);
        }
      }
    }
  };

  for (const link of input.provisioningChildAddons ?? []) {
    if (link.mandatory) {
      lock(link.addonId, { kind: 'provisioning' });
      visit(link.addonId, 0);
    } else if (selected.has(link.addonId) && byId.get(link.addonId)?.onlyAsChild !== true) {
      visit(link.addonId, 0);
    }
  }

  for (const option of input.options) {
    if (option.mandatory) {
      lock(option.id, { kind: 'plan' });
      visit(option.id, 0);
    }
  }

  for (const id of selected) {
    if (byId.get(id)?.onlyAsChild !== true) {
      visit(id, 0);
    }
  }

  return { addonIds: result, locked };
}

/**
 * Optional children of a provisioning option to auto-select when the customer switches to it.
 */
export function provisioningOptionalChildIds(
  provisioningChildAddons: ChildAddonLink[] | undefined,
  options: PlanAddonOptionDto[],
): string[] {
  const byId = new Map(options.map((option) => [option.id, option]));

  return (provisioningChildAddons ?? [])
    .filter((link) => !link.mandatory && byId.has(link.addonId) && byId.get(link.addonId)?.onlyAsChild !== true)
    .map((link) => link.addonId);
}
