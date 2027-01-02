import {
  type AdminDocumentDetail,
  type AdminDocumentListItem,
  type AdminDocumentParty,
  DocumentBlockType,
  type DocumentDefinition,
  DocumentPartyAction,
  DocumentPartyStatus,
  DocumentSource,
  DocumentStatus,
} from '@decabill/documents-api';
import { type OutputLanguage } from '@forepath/shared/backend/util-i18n';

import { DOCUMENT_ENTRY_VERSION } from '../constants/document-versions.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';
import type { AdminDocumentRows } from '../types/admin-documents.types';

import { activeParties } from './party-rules.utils';

function iso(value: Date | string | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

/** Source of a definition: uploaded PDFs only, editor blocks only, or both. */
export function documentSourceOf(definition: DocumentDefinition): DocumentSource {
  const blocks = definition.blocks ?? [];
  const pdf = blocks.filter((block) => block.type === DocumentBlockType.PDF).length;

  if (!pdf) return DocumentSource.EDITOR;

  return blocks.some((block) => block.type !== DocumentBlockType.PDF && block.type !== DocumentBlockType.PAGE_BREAK)
    ? DocumentSource.MIXED
    : DocumentSource.UPLOAD;
}

function mapDocumentParty(party: DocumentPartyEntity, definition: DocumentDefinition): AdminDocumentParty {
  return {
    id: party.id,
    roleKey: party.roleKey ?? null,
    roleLabel: party.roleKey
      ? ((definition.roles ?? []).find((role) => role.key === party.roleKey)?.label ?? null)
      : null,
    kind: party.kind,
    action: party.action,
    userId: party.userId ?? null,
    name: party.name,
    email: party.email,
    company: party.company ?? null,
    addressLines: party.addressLines ?? null,
    signingOrder: party.signingOrder,
    status: party.status,
    invitedAt: iso(party.invitedAt),
    lastRemindedAt: iso(party.lastRemindedAt),
    viewedAt: iso(party.viewedAt),
    signedAt: iso(party.signedAt),
    declinedAt: iso(party.declinedAt),
    declineReason: party.declineReason ?? null,
    method: party.method ?? null,
    replacedByPartyId: party.replacedByPartyId ?? null,
  };
}

export function mapAdminDocumentListItem(
  document: DocumentEntity,
  parties: DocumentPartyEntity[],
  language: OutputLanguage,
): AdminDocumentListItem {
  const active = activeParties(parties);
  const signers = active.filter((party) => party.action === DocumentPartyAction.SIGN);

  return {
    id: document.id,
    number: document.number,
    title: document.title,
    language: language,
    status: document.status,
    source: document.source,
    templateId: document.templateId ?? null,
    templateVersionId: document.templateVersionId ?? null,
    customerUserId: document.customerUserId ?? null,
    partyCounts: {
      signers: signers.length,
      signed: signers.filter((party) => party.status === DocumentPartyStatus.SIGNED).length,
      cc: active.length - signers.length,
    },
    sentAt: iso(document.sentAt),
    expiresAt: iso(document.expiresAt),
    completedAt: iso(document.completedAt),
    declinedAt: iso(document.declinedAt),
    voidedAt: iso(document.voidedAt),
    expiredAt: iso(document.expiredAt),
    createdAt: iso(document.createdAt) as string,
    updatedAt: iso(document.updatedAt) as string,
  };
}

export function mapAdminDocument(document: DocumentEntity, rows: AdminDocumentRows): AdminDocumentDetail {
  const { parties } = rows;
  const definition = document.frozenDefinition ?? document.definition;

  return {
    ...mapAdminDocumentListItem(document, parties, rows.language),
    entryVersion: DOCUMENT_ENTRY_VERSION.of(document),
    definition: document.definition,
    frozenDefinition: document.frozenDefinition ?? null,
    message: document.message ?? null,
    reminderFirstDays: document.reminderFirstDays ?? null,
    reminderIntervalDays: document.reminderIntervalDays ?? null,
    nextReminderAt: iso(document.nextReminderAt),
    allowPaper: document.allowPaper,
    sharedWithCustomer: document.sharedWithCustomer,
    contentSha256: document.contentSha256 ?? null,
    contentPageCount: document.contentPageCount ?? null,
    hasContent: Boolean(document.contentStorageKey),
    hasFinal: document.status === DocumentStatus.COMPLETED && Boolean(document.finalStorageKey),
    finalSha256: document.finalSha256 ?? null,
    voidReason: document.voidReason ?? null,
    deliveredAt: iso(document.deliveredAt),
    deliveredVia: document.deliveredVia ?? null,
    createdByUserId: document.createdByUserId ?? null,
    parties: parties.map((party) => mapDocumentParty(party, definition)),
    fields: rows.fields.map((field) => ({
      id: field.id,
      fieldKey: field.fieldKey,
      type: field.type,
      roleKey: field.roleKey,
      required: field.required,
      blockId: field.blockId,
      areas: field.areas,
      filled: Boolean(field.filledAt),
    })),
    links: rows.links.map((link) => ({
      id: link.id,
      linkType: link.linkType,
      targetId: link.targetId,
      label: link.label,
      createdAt: iso(link.createdAt) as string,
    })),
    events: rows.events.map((event) => ({
      id: event.id,
      type: event.type,
      partyId: event.partyId ?? null,
      actorUserId: event.actorUserId ?? null,
      details: event.details ?? null,
      createdAt: iso(event.createdAt) as string,
    })),
    signatures: rows.signatures.map((signature) => ({
      id: signature.id,
      partyId: signature.partyId,
      signerName: signature.signerName,
      method: signature.method,
      authMethod: signature.authMethod,
      keyFingerprint: signature.keyFingerprint,
      signedAt: iso(signature.signedAt) as string,
    })),
    sendProblems: rows.sendProblems,
    buildingBlocks: rows.buildingBlocks,
  };
}
