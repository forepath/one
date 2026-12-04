export const DUNNING_ENQUEUE = Symbol('DUNNING_ENQUEUE');

export interface DunningUnitPayload {
  tenantId: string;
  invoiceId: string;
}

/** Hands an invoice's dunning sync to the background queue (BullMQ in the billing manager app). */
export interface DunningEnqueuePort {
  enqueueInvoice(payload: DunningUnitPayload, options?: { delayMs?: number }): Promise<void>;
}
