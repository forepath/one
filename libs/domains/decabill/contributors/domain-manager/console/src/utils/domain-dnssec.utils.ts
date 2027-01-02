import type { DomainDsForm, DomainDsRecord } from '../types/domain-manager.types';

/** The record for the typed fields, or `null` while they are not complete. */
export function parseDsRecord({
  keyTag,
  algorithm,
  digestType,
  digest,
  publicKey,
}: DomainDsForm): DomainDsRecord | null {
  const compact = digest.replace(/\s/g, '');
  const key = publicKey.replace(/\s/g, '');
  const numbers = [keyTag, algorithm, digestType].map((value) => Number(value));

  if (!String(keyTag).trim() || numbers.some((value) => !Number.isInteger(value) || value < 0)) return null;

  if (!/^[0-9a-fA-F]{40,128}$/.test(compact) || (key && !/^[A-Za-z0-9+/]+={0,2}$/.test(key))) return null;

  return {
    keyTag: numbers[0],
    algorithm: numbers[1],
    digestType: numbers[2],
    digest: compact,
    ...(key ? { publicKey: key } : {}),
  };
}
