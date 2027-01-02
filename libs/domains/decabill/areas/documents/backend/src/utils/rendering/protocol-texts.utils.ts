import { DocumentPartyKind } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { ProtocolSignature } from '../../types/document-protocol.types';

/** Display name of a language in that language (`English`, `Deutsch`). */
export function languageDisplayName(language: OutputLanguage): string {
  try {
    const name = new Intl.DisplayNames([language], { type: 'language' }).of(language);

    return name ? name.charAt(0).toLocaleUpperCase(language) + name.slice(1) : language;
  } catch {
    return language;
  }
}

export function partyLabel(
  signature: ProtocolSignature,
  t: (key: string, params?: Record<string, string>) => string,
): string {
  const number = signature.accountNumber?.trim();

  if (signature.kind === DocumentPartyKind.CUSTOMER) {
    return number
      ? t('documents.protocol.kind.customerNumbered', { customerNumber: number })
      : t('documents.protocol.kind.customer');
  }

  if (signature.kind === DocumentPartyKind.EMPLOYEE) {
    return number
      ? t('documents.protocol.kind.employeeNumbered', { employeeNumber: number })
      : t('documents.protocol.kind.employee');
  }

  return t('documents.protocol.kind.external');
}
