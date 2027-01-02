/** An event as it goes to webhooks and to the listeners of the process. */
export interface PublishedEvent {
  readonly type: string;
  /** Tenant, or `instance` in applications without tenants. */
  readonly scopeKey: string;
  /** Customer or workspace that the event belongs to. */
  readonly clientId?: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly correlationId?: string;
}

export type PublishedEventListener = (event: PublishedEvent) => void;

export interface EventDelivery {
  /** Never fails and does not wait for the delivery. */
  publish(event: PublishedEvent): void;
  /** Hears every event of this process. Returns how to stop. */
  addListener(listener: PublishedEventListener): () => void;
}
