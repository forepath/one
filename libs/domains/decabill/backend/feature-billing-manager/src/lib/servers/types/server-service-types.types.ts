/** What decides which provider creates a server. */
export interface ServerServiceType {
  provider?: string | null;
  allowedProviders?: readonly string[] | null;
  /** Credentials and presets of the operator. Secrets. */
  providerDefaults?: Record<string, string> | null;
}

/** Providers of the service types. Answered by whoever owns the service types. */
export interface ServerServiceTypesApi {
  /** Answers 404 for an unknown one. */
  get(serviceTypeId: string): Promise<ServerServiceType>;
}
