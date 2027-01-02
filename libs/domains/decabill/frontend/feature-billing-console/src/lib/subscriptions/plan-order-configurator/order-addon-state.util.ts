import {
  isAddonParentRequirement,
  provisioningOptionalChildIds,
  resolveOrderAddonSelection,
  type AddonRequirement,
  type ChildAddonLink,
  type PlanAddonOptionDto,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Addon selection of an order form (customer order, cart line, offer line). */
export interface OrderAddonState {
  /** The customer's own picks: selected addons nothing requires (locked addons are never picks). */
  picks: Set<string>;
  /** Resolved selection in the persisted order (required first, parents before their children). */
  addonIds: string[];
  /** Addons that cannot be deselected and what requires each of them. */
  locked: Map<string, AddonRequirement[]>;
}

export interface ResolveOrderAddonStateInput {
  picks: Iterable<string>;
  options: PlanAddonOptionDto[];
  provisioningChildAddons?: ChildAddonLink[];
  /** Ids the customer just ticked: their optional children are auto-selected once. */
  newlyChecked?: Iterable<string>;
}

/**
 * Resolves the selection from the customer's picks. Locked addons are dropped from the picks so that unticking a
 * parent (or switching the provisioning option) releases the children it required. Required modules (locked only as
 * `dependency`) stay picks: unticking the dependent never removes them.
 */
export function resolveOrderAddonState(input: ResolveOrderAddonStateInput): OrderAddonState {
  const { addonIds, locked } = resolveOrderAddonSelection({
    selected: input.picks,
    options: input.options,
    provisioningChildAddons: input.provisioningChildAddons,
    newlyChecked: input.newlyChecked,
  });

  return {
    picks: new Set(
      addonIds.filter(
        (id) => !locked.has(id) || locked.get(id)?.every((requirement) => requirement.kind === 'dependency') === true,
      ),
    ),
    addonIds,
    locked,
  };
}

/**
 * Picks after switching the provisioning option: the previous option's children are released, the optional
 * children of the new option are pre-selected (its mandatory children are locked by the resolver).
 */
export function switchProvisioningOptionPicks(
  picks: Iterable<string>,
  previousChildAddons: ChildAddonLink[] | undefined,
  nextChildAddons: ChildAddonLink[] | undefined,
  options: PlanAddonOptionDto[],
): Set<string> {
  const result = new Set(picks);

  for (const link of previousChildAddons ?? []) {
    result.delete(link.addonId);
  }

  for (const id of provisioningOptionalChildIds(nextChildAddons, options)) {
    result.add(id);
  }

  return result;
}

/**
 * Order field values for the selected addons: kept for addons that stay selected, empty values for newly selected
 * addons with order fields (as for plan-mandatory addons), dropped for deselected addons.
 */
export function syncOrderAddonConfigs(
  addonIds: Iterable<string>,
  options: PlanAddonOptionDto[],
  configs: Record<string, Record<string, string>>,
): Record<string, Record<string, string>> {
  const result: Record<string, Record<string, string>> = {};

  for (const addonId of addonIds) {
    const option = options.find((entry) => entry.id === addonId);

    if (!option?.orderFields?.length) {
      continue;
    }

    result[addonId] = configs[addonId] ?? Object.fromEntries(option.orderFields.map((field) => [field.key, '']));
  }

  return result;
}

/** Options shown to the customer: options only orderable as children stay hidden until something requires them. */
export function visibleOrderAddonOptions(
  options: PlanAddonOptionDto[],
  selectedIds: { has(id: string): boolean },
): PlanAddonOptionDto[] {
  return options.filter((option) => option.onlyAsChild !== true || selectedIds.has(option.id));
}

/**
 * Short hint naming what requires a locked addon. Plan-mandatory addons keep their own badge/hint (null here).
 */
export function orderAddonLockHint(
  requirements: AddonRequirement[] | undefined,
  options: Array<{ id: string; name: string }>,
): string | null {
  if (!requirements?.length || requirements.some((requirement) => requirement.kind === 'plan')) {
    return null;
  }

  const names = [
    ...new Set(
      requirements
        .filter(isAddonParentRequirement)
        .map((requirement) => options.find((option) => option.id === requirement.addonId)?.name ?? requirement.addonId),
    ),
  ];

  if (names.length > 0) {
    const parents = names.join(', ');

    return $localize`:@@featureSubscriptions-addonRequiredByAddon:Required by ${parents}:parents:`;
  }

  // Server-side locks (module guards) carry their own display reason.
  const reasons = [
    ...new Set(
      requirements
        .filter(
          (requirement): requirement is { kind: 'guard'; code: string; reason: string } => requirement.kind === 'guard',
        )
        .map((requirement) => requirement.reason.trim())
        .filter((reason) => reason.length > 0),
    ),
  ];

  if (reasons.length > 0) {
    return reasons.join('; ');
  }

  if (!requirements.some((requirement) => requirement.kind === 'provisioning')) {
    return null;
  }

  return $localize`:@@featureSubscriptions-addonRequiredByProvisioning:Required by the selected setup option`;
}
