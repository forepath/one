import { isIP } from 'node:net';

/** Addresses our requests come from (`BILLING_OUTBOUND_ADDRESSES`), for providers that only accept allowed ones. */
export function outboundAddresses(): string[] {
  return [
    ...new Set(
      (process.env.BILLING_OUTBOUND_ADDRESSES ?? '')
        .split(/[\s,;]+/)
        .map((value) => value.trim())
        .filter((value) => isIP(value) !== 0),
    ),
  ];
}
