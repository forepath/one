export interface AntivirusSummaryInput {
  itemId: string;
  subscriptionId: string;
  installed: boolean;
  engineVersion: string | null;
  signatureVersion: string | null;
  signaturesUpdatedAt: Date | null;
  daemonActive: boolean;
  /** The host runs in daemon mode (absent: kept). */
  daemonExpected?: boolean;
  quarantineCount: number;
  lastCollectedAt: Date;
  /** Only set when a scan finished (keeps the previous values otherwise). */
  lastScan?: { at: Date; infectedFiles: number };
}
