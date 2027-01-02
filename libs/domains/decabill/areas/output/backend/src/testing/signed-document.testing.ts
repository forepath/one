import { DocumentStatus } from '@decabill/documents-api';

export const SIGNED_AT = new Date('2026-12-18T12:00:00Z');
export const DELIVERED_AT = new Date('2026-12-19T09:00:00Z');

interface TestSignedDocument extends Record<string, unknown> {
  id: string;
  number: string;
  status: DocumentStatus;
  customerUserId: string;
  finalStorageKey: string;
  contentStorageKey: string;
  completedAt: Date;
  deliveredAt: Date;
  language: string;
}

/** A completed document that is marked as sent. */
export const createSignedDocument = (patch: Record<string, unknown> = {}): TestSignedDocument => ({
  id: 'doc-1',
  number: 'DOC-2026-00001',
  status: DocumentStatus.COMPLETED,
  customerUserId: 'cust-1',
  finalStorageKey: 't/DOC-2026-00001/DOC-2026-00001-signed.pdf',
  contentStorageKey: 't/DOC-2026-00001/DOC-2026-00001-content.pdf',
  completedAt: SIGNED_AT,
  deliveredAt: DELIVERED_AT,
  language: 'de',
  ...patch,
});
