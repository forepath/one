/**
 * Per-client limit of the public (unauthenticated) submission routes: contact requests, content reports and
 * vulnerability reports. Stricter than the app default; Turnstile still applies on top.
 */
export const PUBLIC_SUBMISSION_THROTTLE = { default: { limit: 5, ttl: 60_000 } };
