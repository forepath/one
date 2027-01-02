/** Unauthenticated signing links: stricter per-client limit (link checks, emailed codes, code guesses). */
export const PUBLIC_DOCUMENT_SIGNING_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
