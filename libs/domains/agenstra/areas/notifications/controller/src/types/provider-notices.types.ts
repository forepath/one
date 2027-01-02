/** What the call of a provider belongs to. */
export interface ProviderNoticeDefaults {
  clientId?: string | null;
}

/** Names what a provider reports, so that it can be resolved later. */
export interface ProviderProblem {
  readonly providerKey: string;
  /** `<provider>.<code>` */
  readonly code: string;
  readonly clientId: string | null;
}
