export interface AgentConfigLayerSnapshot {
  config?: Record<string, unknown> | null;
  overrides?: Record<string, unknown> | null;
  locks?: readonly string[] | null;
}

export interface AgentConfigChangeSummary {
  changedRoots: string[];
  securityRootsChanged: string[];
  locksChanged: boolean;
  secretKeysChanged: string[];
}
