export interface UpdateManagerSetupRequest {
  subscriptionId: string;
  itemId?: string;
  addonId?: string;
  /** Automatic updates chosen with the order; without a valid choice the default of the catalog add-on applies. */
  automaticUpdates?: unknown;
}

/** How often and how long the removal waits for a task that still runs. */
export interface UpdateManagerSetupWait {
  pollMs?: number;
  maxWaitMs?: number;
}
