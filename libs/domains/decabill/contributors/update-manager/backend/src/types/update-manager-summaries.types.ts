export interface UpdateManagerSummaryInput {
  itemId: string;
  subscriptionId: string;
  osId: string | null;
  osVersion: string | null;
  managers: Array<{ manager: string; pendingCount: number; securityCount: number }>;
  pendingCount: number;
  securityCount: number;
  rebootRequired: boolean;
  automaticUpdates: string | null;
  toolingInstalled: boolean;
  lastCheckedAt: Date;
}
