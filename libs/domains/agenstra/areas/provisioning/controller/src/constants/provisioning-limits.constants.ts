/** Per address. Every new server costs the operator money, so the general limit is too high for them. */
export const PROVISIONING_THROTTLE = { default: { limit: 5, ttl: 60_000 } } as const;
