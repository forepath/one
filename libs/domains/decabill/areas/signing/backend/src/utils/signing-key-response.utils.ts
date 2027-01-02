import type { SigningKeyResponse } from '@decabill/signing-api';

import type { SigningKeyEntity } from '../entities/signing-key.entity';

/** Only public data of the key. */
export function toSigningKeyResponse(row: SigningKeyEntity): SigningKeyResponse {
  return {
    id: row.id,
    kind: row.kind,
    ownerType: row.ownerType,
    ownerId: row.ownerId ?? null,
    algorithm: row.algorithm,
    subjectName: row.subjectName,
    fingerprint: row.fingerprint,
    certificateSerial: row.certificateSerial,
    notBefore: row.notBefore.toISOString(),
    notAfter: row.notAfter.toISOString(),
    createdAt: row.createdAt.toISOString(),
    retiredAt: row.retiredAt ? row.retiredAt.toISOString() : null,
  };
}
