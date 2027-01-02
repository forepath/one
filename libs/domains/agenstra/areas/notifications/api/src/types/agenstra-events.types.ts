/** What happened, as receivers of webhooks see it. */
export interface AgenstraEvent {
  readonly data: Record<string, unknown>;
  /** The workspace that it belongs to. Without one it concerns the whole installation. */
  readonly clientId?: string;
}

/** `data` is the object that also goes to the webhooks, so listeners only read it. */
export type AgenstraEventListener = (
  type: string,
  clientId: string | undefined,
  data: Readonly<Record<string, unknown>>,
) => void;
