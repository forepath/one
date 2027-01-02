import type { AgenstraEvent, AgenstraEventListener } from './types/agenstra-events.types';

/**
 * Sends events to webhooks and to the consoles. Payloads have ids, names and codes, never secrets. Services name the
 * events that they send: `AgenstraEventsApi<TicketsEventType>`.
 */
export interface AgenstraEventsApi<Type extends string = string> {
  /** The area that the event is about builds it. Returns at once, errors of the delivery are only logged. */
  publish(type: Type, event: AgenstraEvent): void;
  /** Hears of every event of this process. Errors of listeners have no effect. Returns a function that ends it. */
  addListener(listener: AgenstraEventListener): () => void;
}

/** Notices of cloud and import providers. On the server, inject it with `ProviderNotifySink` of the host API. */
export interface ProviderNoticesApi<Sink = unknown> {
  /** For one call of a provider. It never throws. A `clientId` here wins over the one that the provider names. */
  createSink(providerKey: string, defaults?: { clientId?: string | null }): Sink;
}
