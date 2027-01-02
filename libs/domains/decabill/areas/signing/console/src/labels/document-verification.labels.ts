import type {
  DocumentIdLookupResult,
  DocumentVerificationSignature,
  DocumentVerificationVerdict,
} from '@decabill/signing-api';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcAlertVariant } from '@forepath/shared/frontend/ui-components';

export const VERIFICATION_VERDICT_VARIANTS: Readonly<Record<DocumentVerificationVerdict, FpcAlertVariant>> = {
  authentic: 'success',
  unknown: 'warning',
  modified: 'danger',
  invalid: 'danger',
};

export function describeVerificationVerdict(verdict: DocumentVerificationVerdict): string {
  switch (verdict) {
    case 'authentic':
      return $localize`:@@signing-verify-verdictAuthentic:The document is authentic: it was issued here and has not been changed since.`;
    case 'modified':
      return $localize`:@@signing-verify-verdictModified:The document was changed after it was signed. Do not rely on its content.`;
    case 'invalid':
      return $localize`:@@signing-verify-verdictInvalid:The signatures of the document are not valid.`;
    default:
      return $localize`:@@signing-verify-verdictUnknown:The document is not known here. It was not issued by this service or it is not the original file.`;
  }
}

export function describeSignatureKind(signature: DocumentVerificationSignature): string {
  switch (signature.kind) {
    case 'platform_seal':
      return $localize`:@@signing-verify-kindSeal:Seal`;
    case 'signer':
      return $localize`:@@signing-verify-kindSigner:Signer`;
    default:
      return $localize`:@@signing-verify-kindOther:Other signature`;
  }
}

/** For a document id that exists. */
export function describeLookup({ documentId, registeredAt, signed }: DocumentIdLookupResult): string {
  const registered = formatBillingDateTime(registeredAt ?? null);
  const found = $localize`:@@signing-verify-lookupFound:Document ID ${documentId ?? ''}:documentId: is registered here (registered ${registered}:registeredAt:).`;

  return signed ? `${found} ${$localize`:@@signing-verify-lookupSigned:The registry entry is sealed.`}` : found;
}
