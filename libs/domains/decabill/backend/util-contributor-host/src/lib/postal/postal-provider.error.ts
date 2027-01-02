/**
 * Provider failure. `retryable` marks transient problems (network, rate limit, provider outage); everything else
 * (rejected credentials, invalid document) needs an admin.
 */
export class PostalProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'PostalProviderError';
  }
}
