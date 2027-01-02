/** A person with a session of the console. */
export interface ConsoleSession {
  readonly userId: string;
  /** Administrators and managers, they see every workspace. */
  readonly isStaff: boolean;
  /** Workspaces of everyone else, empty for staff. */
  readonly workspaceIds: readonly string[];
}

/** Checks who wants to connect. */
export interface ConsoleSessions {
  /** `null` for access tokens, the static credential and locked accounts. */
  find(connection: { authorization?: string; transport?: unknown }): Promise<ConsoleSession | null>;
}
