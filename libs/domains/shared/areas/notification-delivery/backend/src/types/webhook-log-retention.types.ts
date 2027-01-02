export interface WebhookDeliveryLogRetentionPolicy {
  retentionDays: number;
  maxEntries: number;
}

export interface WebhookDeliveryLogRetentionSource {
  deliveryLogRetentionDays?: number | null;
  deliveryLogMaxEntries?: number | null;
}

export interface WebhookDeliveryRetentionResult {
  deletedByAge: number;
  deletedByCount: number;
}
