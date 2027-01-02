import type { SigningKeyKind, SigningKeyOwnerType } from '@decabill/signing-api';

export function describeKeyKind(kind: SigningKeyKind): string {
  switch (kind) {
    case 'tenant_ca':
      return $localize`:@@signing-keys-kindTenantCa:Tenant root`;
    case 'platform_seal':
      return $localize`:@@signing-keys-kindPlatformSeal:Platform seal`;
    case 'signer':
      return $localize`:@@signing-keys-kindSigner:Signer`;
  }
}

export function describeKeyOwner(ownerType: SigningKeyOwnerType): string {
  switch (ownerType) {
    case 'tenant':
      return $localize`:@@signing-keys-ownerTenant:Tenant`;
    case 'user':
      return $localize`:@@signing-keys-ownerUser:Account`;
    case 'external_signer':
      return $localize`:@@signing-keys-ownerExternal:External signer`;
  }
}
