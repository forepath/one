/**
 * Child addons: catalog addons, scripts and integrated stacks may include further addons.
 * - childAddonIds: string[] of addon UUIDs selected together with the parent
 * - mandatoryChildAddonIds: string[] (subset of childAddonIds) that cannot be deselected while the parent is selected
 *
 * Code modules (DYNAMIC_ADDON_MODULES, DYNAMIC_SCRIPT_MODULES, DYNAMIC_INTEGRATED_STACK_MODULES) declare children
 * by addon key (`DeclaredChildAddon`), resolved per tenant at runtime.
 */

/** Maximum nesting below a parent (A → B → C … counts each level). */
export const MAX_CHILD_ADDON_DEPTH = 5;
/** Maximum direct children of one parent. */
export const MAX_CHILD_ADDONS = 50;

/** Child addon declared by a code module; `addonKey` is the catalog addon key of the tenant. */
export interface DeclaredChildAddon {
  addonKey: string;
  mandatory?: boolean;
}

export interface ChildAddonLink {
  addonId: string;
  mandatory: boolean;
  /** Declared by a code module (read-only for admins). */
  declared?: boolean;
  /**
   * Required module of the parent (`BillingAddonModule.requiredModules`): selected (and implicitly allowed) like a
   * mandatory child, but never removed together with the parent. Always `mandatory` and `declared`.
   */
  dependency?: true;
}

export interface ChildAddonLists {
  childAddonIds: string[];
  mandatoryChildAddonIds: string[];
}

function uniqueTrimmedStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of raw) {
    if (typeof entry !== 'string') {
      continue;
    }

    const id = entry.trim();

    if (!id || seen.has(id)) {
      continue;
    }

    seen.add(id);
    result.push(id);
  }

  return result;
}

/** Deduplicates both lists and drops mandatory ids that are not children. */
export function normalizeChildAddonLists(childAddonIds: unknown, mandatoryChildAddonIds: unknown): ChildAddonLists {
  const children = uniqueTrimmedStrings(childAddonIds);
  const childSet = new Set(children);
  const mandatory = uniqueTrimmedStrings(mandatoryChildAddonIds).filter((id) => childSet.has(id));

  return { childAddonIds: children, mandatoryChildAddonIds: mandatory };
}

export function childAddonLinksFromLists(childAddonIds: unknown, mandatoryChildAddonIds: unknown): ChildAddonLink[] {
  const lists = normalizeChildAddonLists(childAddonIds, mandatoryChildAddonIds);
  const mandatory = new Set(lists.mandatoryChildAddonIds);

  return lists.childAddonIds.map((addonId) => ({ addonId, mandatory: mandatory.has(addonId) }));
}

/** Normalizes declared module children: trims keys, drops blanks and duplicates (mandatory wins). */
export function normalizeDeclaredChildAddons(declared: unknown): DeclaredChildAddon[] {
  if (!Array.isArray(declared)) {
    return [];
  }

  const byKey = new Map<string, DeclaredChildAddon>();

  for (const entry of declared) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }

    const rawKey = (entry as Record<string, unknown>)['addonKey'];
    const key = typeof rawKey === 'string' ? rawKey.trim() : '';

    if (!key) {
      continue;
    }

    const mandatory = (entry as Record<string, unknown>)['mandatory'] === true;
    const existing = byKey.get(key);

    byKey.set(key, { addonKey: key, mandatory: mandatory || existing?.mandatory === true });
  }

  return [...byKey.values()];
}

/**
 * Merges link lists; a child present in several lists is mandatory if any list marks it mandatory and declared if
 * any declaration contributes it.
 */
export function mergeChildAddonLinks(...lists: ChildAddonLink[][]): ChildAddonLink[] {
  const merged = new Map<string, ChildAddonLink>();

  for (const list of lists) {
    for (const link of list) {
      const existing = merged.get(link.addonId);

      merged.set(link.addonId, {
        addonId: link.addonId,
        mandatory: link.mandatory || existing?.mandatory === true,
        ...(link.declared || existing?.declared ? { declared: true } : {}),
        ...(link.dependency || existing?.dependency ? { dependency: true as const } : {}),
      });
    }
  }

  return [...merged.values()];
}

export type ChildAddonGraphError =
  | { code: 'self_reference'; addonId: string }
  | { code: 'cycle'; addonId: string }
  | { code: 'too_deep' }
  | { code: 'too_many'; count: number };

/**
 * Validates a parent's direct children against the existing graph: no self reference, no cycle back to the parent,
 * nesting at most MAX_CHILD_ADDON_DEPTH, at most MAX_CHILD_ADDONS direct children.
 * `parentAddonId` is null for non-addon parents (scripts, integrated stacks), which cannot be part of a cycle.
 */
export function findChildAddonGraphError(
  parentAddonId: string | null,
  directChildIds: string[],
  childrenOf: (addonId: string) => string[],
): ChildAddonGraphError | null {
  if (directChildIds.length > MAX_CHILD_ADDONS) {
    return { code: 'too_many', count: directChildIds.length };
  }

  if (parentAddonId && directChildIds.includes(parentAddonId)) {
    return { code: 'self_reference', addonId: parentAddonId };
  }

  // Depth-first walk with the current path to detect cycles and measure depth.
  const walk = (addonId: string, depth: number, path: Set<string>): ChildAddonGraphError | null => {
    if (depth > MAX_CHILD_ADDON_DEPTH) {
      return { code: 'too_deep' };
    }

    if (parentAddonId && addonId === parentAddonId) {
      return { code: 'cycle', addonId };
    }

    if (path.has(addonId)) {
      return { code: 'cycle', addonId };
    }

    path.add(addonId);

    for (const childId of childrenOf(addonId)) {
      const error = walk(childId, depth + 1, path);

      if (error) {
        return error;
      }
    }

    path.delete(addonId);

    return null;
  };

  for (const childId of directChildIds) {
    const error = walk(childId, 1, new Set());

    if (error) {
      return error;
    }
  }

  return null;
}

export function describeChildAddonGraphError(error: ChildAddonGraphError): string {
  switch (error.code) {
    case 'self_reference':
      return 'An addon cannot include itself as a child addon';
    case 'cycle':
      return `Child addons must not form a cycle (addon ${error.addonId})`;
    case 'too_deep':
      return `Child addons may be nested at most ${MAX_CHILD_ADDON_DEPTH} levels deep`;
    case 'too_many':
      return `At most ${MAX_CHILD_ADDONS} child addons are allowed (got ${error.count})`;
  }
}

export interface AddonSelectionRoot {
  addonId: string;
  /** Label of what requires this root (plan, provisioning option); undefined for customer picks. */
  requiredBy?: string;
  /** Root is required (plan-mandatory or a mandatory provisioning child). */
  mandatory: boolean;
}

export interface ExpandedAddonSelection {
  /** Final addon ids, parents before their children (depth-first preorder). */
  addonIds: string[];
  /** Ids pulled in only as mandatory children (allowed implicitly even when the plan does not list them). */
  impliedIds: string[];
  /** Mandatory ids and what requires them (addon ids of parents, or root labels). */
  requiredBy: Record<string, string[]>;
}

/**
 * Expands a selection with child addons:
 * - mandatory children of every selected addon (and of mandatory roots) are always included and implicitly allowed;
 * - optional children are included only when explicitly requested and allowed by the plan;
 * - requested ids outside `allowed` and not implied are left in place for the caller's allowed-check to reject.
 * Order: roots in the given order, each followed by its subtree (parent before children). Cycles in stored data are
 * cut by the visited set; depth is capped at MAX_CHILD_ADDON_DEPTH.
 */
export function expandAddonSelection(params: {
  roots: AddonSelectionRoot[];
  requestedIds: Iterable<string>;
  allowedIds: Iterable<string>;
  childrenOf: (addonId: string) => ChildAddonLink[];
}): ExpandedAddonSelection {
  const requested = new Set(params.requestedIds);
  const allowed = new Set(params.allowedIds);
  const result: string[] = [];
  const included = new Set<string>();
  const implied = new Set<string>();
  const requiredBy: Record<string, string[]> = {};
  const addRequiredBy = (addonId: string, by: string): void => {
    const list = requiredBy[addonId] ?? (requiredBy[addonId] = []);

    if (!list.includes(by)) {
      list.push(by);
    }
  };
  const visit = (addonId: string, depth: number): void => {
    if (included.has(addonId)) {
      return;
    }

    included.add(addonId);
    result.push(addonId);

    if (depth >= MAX_CHILD_ADDON_DEPTH) {
      return;
    }

    for (const link of params.childrenOf(addonId)) {
      if (link.mandatory) {
        addRequiredBy(link.addonId, addonId);

        if (!allowed.has(link.addonId) && !requested.has(link.addonId) && !included.has(link.addonId)) {
          implied.add(link.addonId);
        }

        visit(link.addonId, depth + 1);
      } else if (requested.has(link.addonId) && allowed.has(link.addonId)) {
        visit(link.addonId, depth + 1);
      }
    }
  };

  for (const root of params.roots) {
    if (root.mandatory) {
      if (root.requiredBy) {
        addRequiredBy(root.addonId, root.requiredBy);
      }

      if (!allowed.has(root.addonId) && !requested.has(root.addonId) && !included.has(root.addonId)) {
        implied.add(root.addonId);
      }
    }

    visit(root.addonId, 0);
  }

  for (const id of implied) {
    if (allowed.has(id)) {
      implied.delete(id);
    }
  }

  return { addonIds: result, impliedIds: [...implied], requiredBy };
}

/**
 * Ids that stay required after removing `removeIds` from `activeIds`: plan-mandatory / provisioning roots and the
 * mandatory closure of every addon that remains active. Used for mid-life cascade removal.
 */
export function collectRequiredAddonIds(params: {
  rootIds: Iterable<string>;
  keptActiveIds: Iterable<string>;
  childrenOf: (addonId: string) => ChildAddonLink[];
}): Set<string> {
  const required = new Set<string>();
  const expand = (addonId: string, depth: number): void => {
    if (depth >= MAX_CHILD_ADDON_DEPTH) {
      return;
    }

    for (const link of params.childrenOf(addonId)) {
      if (!link.mandatory || required.has(link.addonId)) {
        continue;
      }

      required.add(link.addonId);
      expand(link.addonId, depth + 1);
    }
  };

  for (const id of params.rootIds) {
    required.add(id);
    expand(id, 0);
  }

  for (const id of params.keptActiveIds) {
    expand(id, 0);
  }

  return required;
}
