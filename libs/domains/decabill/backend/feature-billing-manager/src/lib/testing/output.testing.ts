import type { DocumentSent, NewSpoolJob, SpooledJob } from '@decabill/output-api';

export const SPOOL_ID = '11111111-1111-4111-8111-111111111111';

/** Output that takes every job and every file. Created jobs come back as they were asked for. */
export const createTestOutput = () => ({
  createJob: jest.fn(async (job: NewSpoolJob): Promise<never> => job as never),
  archiveExport: jest.fn(async () => ({ storedFileId: 's', storageKey: 'k' })),
  sendDocument: jest.fn(async () => ({ id: 'job-1' })),
  sendPreferredLetter: jest.fn(),
});

export const ARCHIVED_PAYLOAD = { archivedStoredFileId: 's', archivedStorageKey: 'k' };

export const createSpooledJob = (payload: Record<string, unknown>): SpooledJob => ({
  id: 'job-1',
  tenantId: 'acme',
  kind: 'print.invoice_document',
  payload,
});

export const toDownloadJob = (kind: string, title: string, payload: Record<string, unknown>) => ({
  kind,
  outputTarget: 'download',
  title,
  payload,
  createdByUserId: 'admin-1',
});

export const SENT_AT = new Date('2026-11-25T09:00:00Z');

export const createDocumentSent = (channel: DocumentSent['channel']): DocumentSent => ({
  channel,
  sentAt: SENT_AT.toISOString(),
  spoolJobId: 'job-1',
  supplementary: false,
  adminUserId: 'admin-1',
});
