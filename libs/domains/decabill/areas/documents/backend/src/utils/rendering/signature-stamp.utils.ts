import { DocumentSignatureMethod } from '@decabill/documents-api';
import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend/util-i18n';

import { DOCUMENT_TEXTS } from '../../constants/document-texts.constants';
import type { StampSignature } from '../../types/document-stamps.types';

/** Date and time in the signer's time zone (`19 Dec 2026, 14:05 (Europe/Berlin)`); unknown zones fall back to UTC. */
export function formatSignedAt(language: OutputLanguage, signedAt: Date, timeZone: string): string {
  try {
    return `${outputFormatter(language).dateTime(signedAt, timeZone)} (${timeZone})`;
  } catch {
    return `${outputFormatter(language).dateTime(signedAt, 'UTC')} (UTC)`;
  }
}

/** Stamp lines under a signature image, in the document language. */
export function signatureStampLines(language: OutputLanguage, signature: StampSignature): string[] {
  const t = (key: string, params?: Record<string, string>): string => DOCUMENT_TEXTS.translate(language, key, params);
  const lines = [
    t(signature.method === DocumentSignatureMethod.PAPER ? 'documents.stamp.paper' : 'documents.stamp.signedBy', {
      name: signature.signerName,
    }),
    formatSignedAt(language, signature.signedAt, signature.timeZone),
  ];

  if (signature.location?.trim()) {
    lines.push(t('documents.stamp.location', { location: signature.location.trim() }));
  }

  lines.push(
    `${t('documents.stamp.signatureId', { id: signature.signatureIdShort })}, ${t('documents.stamp.key', {
      fingerprint: signature.keyFingerprintShort,
    })}`,
  );

  return lines;
}
