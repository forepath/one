import type { SpooledJob } from '@decabill/output-api';

import { DeliverableDocumentsService } from '../services/deliverable-documents.service';

interface TestDocument {
  userId: string;
  number: string;
  sendEmail: jest.Mock;
  readLetter: jest.Mock;
  recordSent: jest.Mock;
}

type TestSource = Record<'getSendable' | 'claim' | 'release' | 'open' | 'getLetterCover', jest.Mock>;

/** A source of documents whose answers a spec can change, and the registry that knows it for every kind. */
export function createTestDocuments(title = 'Invoice'): {
  document: TestDocument;
  source: TestSource;
  documents: DeliverableDocumentsService;
} {
  const document: TestDocument = {
    userId: 'user-1',
    number: 'INV-1',
    sendEmail: jest.fn(async () => true),
    readLetter: jest.fn(async () => ({
      documentNumber: 'INV-1',
      documentDate: null,
      pdfs: [Buffer.from('%PDF')],
    })),
    recordSent: jest.fn(),
  };
  const source: TestSource = {
    getSendable: jest.fn(async () => ({ userId: document.userId, number: document.number })),
    claim: jest.fn(async () => true),
    release: jest.fn(async () => true),
    open: jest.fn(async () => document),
    getLetterCover: jest.fn(
      async (): Promise<{ customerReference: string | null; language: string | null }> => ({
        customerReference: null,
        language: null,
      }),
    ),
  };
  const registrations = {
    contributions: () =>
      ['invoice', 'credit_note', 'offer', 'dunning_notice', 'order_confirmation', 'signed_document'].map((type) => ({
        value: { type, title, scope: `${type}:admin`, source: Object },
      })),
  };
  const documents = new DeliverableDocumentsService(registrations as never, { get: () => source } as never);

  return { document, source, documents };
}

export const createTestJob = (patch: Partial<SpooledJob>): SpooledJob => ({
  id: 'job-1',
  tenantId: 'tenant-a',
  kind: 'document.send',
  payload: {},
  ...patch,
});
