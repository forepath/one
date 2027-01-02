import type { SigningKeyKind, SigningKeyOwnerType } from '@decabill/signing-api';
import type * as x509 from '@peculiar/x509';

import type { SigningKeyEntity } from '../entities/signing-key.entity';

/** A generated or loaded key pair with its certificate. */
export interface SigningKeyMaterial {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  certificate: x509.X509Certificate;
}

/** Exported (storable) form of a key: PKCS#8 private key (DER, base64), SPKI public key (DER, base64), PEM cert. */
export interface ExportedSigningKey {
  privateKeyPkcs8: string;
  publicKeySpki: string;
  certificatePem: string;
  serialNumber: string;
  fingerprint: string;
  notBefore: Date;
  notAfter: Date;
}

/** A usable key: its row and the loaded key material. */
export interface LoadedSigningKey {
  entity: SigningKeyEntity;
  material: SigningKeyMaterial;
}

/** Whose key it is. Exactly one key of an owner is active. */
export interface SigningKeyOwner {
  tenantId: string;
  kind: SigningKeyKind;
  ownerType: SigningKeyOwnerType;
  ownerId: string | null;
}

export interface SigningKeysFilter {
  kind?: SigningKeyKind;
  ownerType?: SigningKeyOwnerType;
  ownerId?: string;
  search?: string;
}
