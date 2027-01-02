/** Name of the area in live updates. */
export const SIGNING_AREA = 'signing';

export const SigningKeyKind = {
  /** Root certificate of the tenant. It issues all others. */
  TENANT_CA: 'tenant_ca',
  /** Seals every generated document. */
  PLATFORM_SEAL: 'platform_seal',
  /** Key of a person who signs, with or without an account. */
  SIGNER: 'signer',
} as const;
export type SigningKeyKind = (typeof SigningKeyKind)[keyof typeof SigningKeyKind];

export const SigningKeyOwnerType = { TENANT: 'tenant', USER: 'user', EXTERNAL_SIGNER: 'external_signer' } as const;
export type SigningKeyOwnerType = (typeof SigningKeyOwnerType)[keyof typeof SigningKeyOwnerType];

export const SIGNING_KEY_KINDS: readonly SigningKeyKind[] = Object.values(SigningKeyKind);
