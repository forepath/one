import { DOCUMENTS_ADMIN_SCOPE, DOCUMENTS_READ_SCOPE } from '@decabill/documents-api';
import { event, type EventDefinition, type EventOptions } from '@forepath/shared/backend/util-contributors';

import {
  DOCUMENT_COMPLETED_EMAIL,
  DOCUMENT_DECLINED_EMAIL,
  DOCUMENT_EXPIRED_EMAIL,
  DOCUMENT_SIGNATURE_REMINDER_EMAIL,
  DOCUMENT_SIGNATURE_REQUESTED_EMAIL,
  DOCUMENT_SIGNING_CODE_EMAIL,
  DOCUMENT_VOIDED_EMAIL,
} from '../constants/document-emails.constants';
import {
  DocumentBuildingBlockVersionPayload,
  DocumentPartyPayload,
  DocumentPayload,
  DocumentTemplateVersionPayload,
  ReferenceDocumentPayload,
} from '../dto/documents-events.dto';

type Extras = Pick<EventOptions, 'email' | 'notice'>;

const SCOPE = DOCUMENTS_READ_SCOPE;
const documentEvent = (change: string, extras: Extras = {}): EventDefinition =>
  event(`document.${change}`, { payload: DocumentPayload, scope: SCOPE, webhook: true, ...extras });
const partyEvent = (change: string, extras: Extras = {}): EventDefinition =>
  event(`document.party.${change}`, { payload: DocumentPartyPayload, scope: SCOPE, webhook: true, ...extras });

/** The order is the one of the list in the settings of webhooks. */
export const DOCUMENTS_EVENTS: readonly EventDefinition[] = [
  // Only emails. Each goes to exactly one person.
  event('document.signature_requested', {
    payload: DocumentPartyPayload,
    scope: SCOPE,
    webhook: false,
    email: DOCUMENT_SIGNATURE_REQUESTED_EMAIL,
  }),
  event('document.signature_reminder', {
    payload: DocumentPartyPayload,
    scope: SCOPE,
    webhook: false,
    email: DOCUMENT_SIGNATURE_REMINDER_EMAIL,
  }),
  event('document.signing_code', {
    payload: DocumentPartyPayload,
    scope: SCOPE,
    webhook: false,
    email: DOCUMENT_SIGNING_CODE_EMAIL,
  }),
  ...['uploaded', 'deleted'].map((change) =>
    event(`reference_document.${change}`, {
      payload: ReferenceDocumentPayload,
      scope: 'references:read',
      webhook: true,
    }),
  ),
  documentEvent('created'),
  documentEvent('updated'),
  documentEvent('sent'),
  documentEvent('completed', {
    notice: { audience: 'customer', severity: 'success', params: ['documentId', 'number'] },
    email: DOCUMENT_COMPLETED_EMAIL,
  }),
  documentEvent('declined', { email: DOCUMENT_DECLINED_EMAIL }),
  documentEvent('voided', { email: DOCUMENT_VOIDED_EMAIL }),
  documentEvent('expired', { email: DOCUMENT_EXPIRED_EMAIL }),
  documentEvent('deleted'),
  documentEvent('delivered'),
  partyEvent('invited', {
    notice: {
      audience: 'signer',
      severity: 'info',
      params: ['documentId', 'number', 'partyId', 'roleKey', 'action'],
    },
  }),
  partyEvent('viewed'),
  partyEvent('signed'),
  partyEvent('declined'),
  event('document_template.version_published', {
    payload: DocumentTemplateVersionPayload,
    scope: DOCUMENTS_ADMIN_SCOPE,
    webhook: true,
  }),
  event('document_building_block.version_published', {
    payload: DocumentBuildingBlockVersionPayload,
    scope: DOCUMENTS_ADMIN_SCOPE,
    webhook: true,
  }),
];
