import type { ChildAddonLink, ChildAddonLists } from '@forepath/decabill/backend/util-contributor-host';

/** Add-ons that come with a script or a stack. Answered by whoever owns the add-ons. */
export interface ScriptChildAddonsApi {
  /** Refuses unknown and inactive add-ons, and mandatory ones that are not in the list. */
  validate(childAddonIds: unknown, mandatoryChildAddonIds: unknown): Promise<ChildAddonLists>;
  /** What the module of a script declares in its code. */
  listDeclaredForScript(scriptKey: string): Promise<ChildAddonLink[]>;
  /** What a stack declares in its code. */
  listDeclaredForStack(stackKey: string): Promise<ChildAddonLink[]>;
}
