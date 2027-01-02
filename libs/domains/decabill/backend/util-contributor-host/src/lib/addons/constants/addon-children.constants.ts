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
