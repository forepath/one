import { DocumentPartyKind } from '@decabill/documents-api';
import { SigningKeyOwnerType, type SignPdfInput } from '@decabill/signing-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { PDFDocument } from 'pdf-lib';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../entities/document-signature.entity';

/** Where the signed PDF is stored. */
export const signedDocumentStorageKey = (tenantId: string, number: string): string =>
  `${tenantId}/${number}/${number}-signed.pdf`;

/** The evidence row of a signed party (checked to exist before the signed PDF is built). */
export function evidenceOf(
  evidenceByParty: Map<string, DocumentSignatureEntity>,
  partyId: string,
): DocumentSignatureEntity {
  const row = evidenceByParty.get(partyId);

  if (!row) {
    throw new Error(`Signature evidence of party ${partyId} is missing`);
  }

  return row;
}

/** Whose current key signs, should the key of the evidence be missing. */
export function signerOf(party: DocumentPartyEntity, evidence: DocumentSignatureEntity): SignPdfInput['fallback'] {
  const external = party.kind === DocumentPartyKind.EXTERNAL;

  return {
    type: external ? SigningKeyOwnerType.EXTERNAL_SIGNER : SigningKeyOwnerType.USER,
    ownerId: (external ? party.externalSignerId : party.userId) ?? null,
    subject: { commonName: evidence.signerName, email: evidence.signerEmail },
  };
}

/** `sha256:` plus the first 16 hex characters. */
export const shortFingerprint = (fingerprint: string): string =>
  `sha256:${fingerprint.replace(/^sha256:/, '').slice(0, 16)}`;

/** Content pages followed by the protocol pages, one classic-xref file (ready for incremental signatures). */
export async function mergePdfs(
  content: Uint8Array,
  protocol: Uint8Array,
  title: string,
  language: OutputLanguage,
): Promise<Buffer> {
  const merged = await PDFDocument.load(content, { updateMetadata: false });
  const appendix = await PDFDocument.load(protocol);
  const pages = await merged.copyPages(appendix, appendix.getPageIndices());

  pages.forEach((page) => merged.addPage(page));
  merged.setTitle(title);
  merged.setLanguage(language);
  merged.setProducer('Decabill');

  return Buffer.from(await merged.save({ useObjectStreams: false, addDefaultPage: false }));
}
