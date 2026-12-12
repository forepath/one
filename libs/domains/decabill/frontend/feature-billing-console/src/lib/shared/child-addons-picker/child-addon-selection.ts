import type {
  AddonModuleDetail,
  AddonResponse,
  ChildAddonLink,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Admin-managed child addons of an addon, CloudInit config or integrated stack. */
export interface ChildAddonSelection {
  childAddonIds: string[];
  /** Subset of childAddonIds that cannot be deselected while the parent is selected. */
  mandatoryChildAddonIds: string[];
}

export function emptyChildAddonSelection(): ChildAddonSelection {
  return { childAddonIds: [], mandatoryChildAddonIds: [] };
}

/** Includes or removes a child; removing it also clears its mandatory flag. */
export function toggleChildAddon(
  selection: ChildAddonSelection,
  addonId: string,
  checked: boolean,
): ChildAddonSelection {
  if (checked) {
    return {
      childAddonIds: [...new Set([...selection.childAddonIds, addonId])],
      mandatoryChildAddonIds: [...selection.mandatoryChildAddonIds],
    };
  }

  return {
    childAddonIds: selection.childAddonIds.filter((id) => id !== addonId),
    mandatoryChildAddonIds: selection.mandatoryChildAddonIds.filter((id) => id !== addonId),
  };
}

/** Marks or unmarks a child as mandatory; marking it also includes it. */
export function toggleMandatoryChildAddon(
  selection: ChildAddonSelection,
  addonId: string,
  checked: boolean,
): ChildAddonSelection {
  if (checked) {
    return {
      childAddonIds: [...new Set([...selection.childAddonIds, addonId])],
      mandatoryChildAddonIds: [...new Set([...selection.mandatoryChildAddonIds, addonId])],
    };
  }

  return {
    childAddonIds: [...selection.childAddonIds],
    mandatoryChildAddonIds: selection.mandatoryChildAddonIds.filter((id) => id !== addonId),
  };
}

/**
 * Admin-managed selection of a loaded parent: children declared by a code module are shown locked by the picker and
 * left out here.
 */
export function childAddonSelectionOf(source: {
  childAddonIds?: string[] | null;
  mandatoryChildAddonIds?: string[] | null;
  declaredChildAddons?: ChildAddonLink[] | null;
}): ChildAddonSelection {
  return childAddonSelectionPayload(
    {
      childAddonIds: [...(source.childAddonIds ?? [])],
      mandatoryChildAddonIds: [...(source.mandatoryChildAddonIds ?? [])],
    },
    source.declaredChildAddons ?? [],
  );
}

/** Payload lists: declared children are never sent, mandatory ids are always a subset of the child ids. */
export function childAddonSelectionPayload(
  selection: ChildAddonSelection,
  declared: readonly ChildAddonLink[] = [],
): ChildAddonSelection {
  const declaredIds = new Set(declared.map((link) => link.addonId));
  const childAddonIds = [...new Set(selection.childAddonIds)].filter((id) => !declaredIds.has(id));
  const included = new Set(childAddonIds);

  return {
    childAddonIds,
    mandatoryChildAddonIds: [...new Set(selection.mandatoryChildAddonIds)].filter((id) => included.has(id)),
  };
}

/**
 * Children a code module declares (by addon key), mapped to catalog addon ids. Keys without a matching addon in the
 * given list are skipped.
 */
export function moduleDeclaredChildAddons(
  addonModule: AddonModuleDetail | null | undefined,
  addons: readonly AddonResponse[],
): ChildAddonLink[] {
  const idByKey = new Map(addons.map((addon) => [addon.key, addon.id]));
  const links: ChildAddonLink[] = [];

  for (const child of addonModule?.childAddons ?? []) {
    const addonId = idByKey.get(child.addonKey);

    if (addonId && !links.some((link) => link.addonId === addonId)) {
      links.push({ addonId, mandatory: child.mandatory === true, declared: true });
    }
  }

  return links;
}
