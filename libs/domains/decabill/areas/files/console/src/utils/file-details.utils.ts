import type { AdminFileManagerEntry } from '@decabill/files-api';

export function describeHashes({ contentHashes }: AdminFileManagerEntry): string {
  if (!contentHashes) return 'Content hashes pending';

  return [
    `MD5: ${contentHashes.md5}`,
    `SHA-1: ${contentHashes.sha1}`,
    `SHA-256: ${contentHashes.sha256}`,
    `SHA-512: ${contentHashes.sha512}`,
  ].join('\n');
}

export function describeSignature({ signature }: AdminFileManagerEntry): string {
  if (!signature || signature.status === 'pending') return 'Signature pending';

  return [
    `Status: ${signature.status}`,
    `Alg: ${signature.alg ?? '-'}`,
    `Version: ${signature.version ?? '-'}`,
    `Tenant: ${signature.tenantId ?? '-'}`,
    `Signed at: ${signature.signedAt ?? '-'}`,
    `Signature: ${signature.value ?? '-'}`,
  ].join('\n');
}
