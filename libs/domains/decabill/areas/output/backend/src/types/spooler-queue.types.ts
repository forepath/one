export interface SpoolerPayload {
  spoolJobId: string;
  tenantId: string;
}

export interface SpoolerQueue {
  enqueue(payload: SpoolerPayload): Promise<void>;
}
