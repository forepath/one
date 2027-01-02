import type { WorkspaceRecord } from './workspace.types';

/** What another area knows about a workspace. */
export interface WorkspaceDetails {
  /** The application has ordered the server itself. */
  readonly isAutoProvisioned?: boolean;
}

export interface WorkspaceDetailsSource {
  /** An error fails the request for the workspace. */
  describeWorkspace(workspaceId: string): Promise<WorkspaceDetails>;
}

/** Hears of changes. Nobody waits for it, and its errors have no effect. */
export interface WorkspaceListener {
  onCreated?(workspace: WorkspaceRecord, userId?: string): void | Promise<void>;
  onUpdated?(workspace: WorkspaceRecord, userId?: string): void | Promise<void>;
  /** The workspace is still in the database, but not for long. */
  onRemoved?(workspace: WorkspaceRecord, userId?: string): void | Promise<void>;
}

/** Somebody who has to clean up before a workspace disappears, such as the owner of its server. */
export interface WorkspaceRemover {
  /**
   * True when it was responsible and has removed the workspace too, with `WORKSPACE_ADMINISTRATION`. The access was
   * already checked. An error stops the removal.
   */
  removeWorkspace(workspaceId: string): Promise<boolean>;
}
