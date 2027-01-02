export type AntivirusScanKind = 'manual' | 'scheduled';
export type AntivirusScanStatus = 'running' | 'completed' | 'failed' | 'canceled';
export type AntivirusFindingState = 'detected' | 'quarantined' | 'deleted' | 'missing';

/** One detected file of a scan (paths are shown to the service owner and admins only, never in webhooks). */
export interface AntivirusScanFinding {
  id: string;
  path: string;
  signature: string;
  state: AntivirusFindingState;
  /** Quarantine entry of a quarantined finding. */
  quarantineId?: string | null;
  /** `device:inode` of the file right after the scan; actions refuse files that changed (null: cannot be handled). */
  identity?: string | null;
  handledAt?: string | null;
}
