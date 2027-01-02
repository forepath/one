import type { DnsProviderRecordInput } from '@forepath/decabill/backend/util-contributor-host';

export function toFields(input: DnsProviderRecordInput): Record<string, string | number> {
  return {
    name: input.name,
    type: input.type,
    content: input.content,
    ...(input.ttl > 1 ? { ttl: input.ttl } : {}),
    ...(input.type === 'MX' || input.type === 'SRV'
      ? { priority: input.priority ?? (input.type === 'MX' ? 10 : 0) }
      : {}),
  };
}
