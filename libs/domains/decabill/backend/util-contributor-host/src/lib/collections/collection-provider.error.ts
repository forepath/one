/** Provider failure; `retryable` marks transient problems (network, rate limit, outage). */
export class CollectionProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'CollectionProviderError';
  }
}
