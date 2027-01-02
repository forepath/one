import { areaToken, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { WorkspaceDetailsSource, WorkspaceListener, WorkspaceRemover } from '../types/workspace-hooks.types';

/** What other areas add to the answer for a workspace: `contributes: [WORKSPACE_DETAILS(ServersOfWorkspaces)]`. */
export const WORKSPACE_DETAILS = extensionPoint<WorkspaceDetailsSource>('workspaces', 'details');
/** Who hears of new, changed and removed workspaces, in the order of the registrations. */
export const WORKSPACE_LISTENERS = extensionPoint<WorkspaceListener>('workspaces', 'listeners');
/** Who cleans up before a workspace is removed. */
export const WORKSPACE_REMOVERS = extensionPoint<WorkspaceRemover>('workspaces', 'removers');

/**
 * From the application: where the states of the agent managers are kept, which the Updates page shows. The records
 * belong to the library of that page, so they have no type here.
 */
export const MANAGER_STATE_STORE = areaToken<object>('workspaces', 'manager-state-store');
