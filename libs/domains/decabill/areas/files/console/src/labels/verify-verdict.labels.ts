import type { AdminFileVerifyVerdict } from '@decabill/files-api';
import type { FpcAlertVariant } from '@forepath/shared/frontend/ui-components';

export const VERIFY_VERDICT_VARIANTS: Readonly<Record<AdminFileVerifyVerdict, FpcAlertVariant>> = {
  authentic: 'success',
  unsigned: 'warning',
  unknown: 'danger',
  signing_disabled: 'info',
};

export function describeVerifyVerdict(verdict: AdminFileVerifyVerdict): string {
  switch (verdict) {
    case 'authentic':
      return $localize`:@@files-verdictAuthentic:Authentic. This file matches a signed registry entry.`;
    case 'unknown':
      return $localize`:@@files-verdictUnknown:Unknown. No matching signed file was found.`;
    case 'unsigned':
      return $localize`:@@files-verdictUnsigned:Digest matched a registry row, but the signature is missing or invalid.`;
    case 'signing_disabled':
      return $localize`:@@files-verdictSigningDisabled:File signing is not enabled on this deployment.`;
  }
}
