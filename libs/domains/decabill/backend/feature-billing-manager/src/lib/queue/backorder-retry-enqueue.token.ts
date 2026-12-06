export const BACKORDER_RETRY_ENQUEUE = Symbol('BACKORDER_RETRY_ENQUEUE');

export interface BackorderRetryUnitPayload {
  tenantId: string;
  backorderId: string;
}

/** Hands a customer backorder retry to the backorder retry job (BullMQ in the billing manager app). */
export interface BackorderRetryEnqueuePort {
  enqueueRetry(payload: BackorderRetryUnitPayload): Promise<void>;
}
