import type { DeliverableDocumentType, DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import type { SpoolJobKind, SpoolJobStatus, SpoolOutputTarget } from '../constants/spool-jobs.constants';

/** One job with what people see of it. */
export interface SpoolJob {
  id: string;
  kind: SpoolJobKind;
  status: SpoolJobStatus;
  outputTarget: SpoolOutputTarget;
  title: string;
  documentType: string | null;
  documentId: string | null;
  attempts: number;
  error: string | null;
  /** Whether there is a file to download. */
  hasFile: boolean;
  fileName: string | null;
  fileSize: number | null;
  /** Number of the letter at the postal service. */
  externalLetterId: string | null;
  canRetry: boolean;
  canCancel: boolean;
  createdByUserId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface SpoolJobList {
  items: SpoolJob[];
  total: number;
  limit: number;
  offset: number;
  /** Jobs of the tenant per status. */
  counts: Partial<Record<SpoolJobStatus, number>>;
}

export interface SpoolJobQuery {
  status?: SpoolJobStatus;
  kind?: SpoolJobKind;
  documentType?: string;
  documentId?: string;
  limit?: number;
  offset?: number;
}

export interface NewSpoolJob {
  kind: SpoolJobKind;
  outputTarget: SpoolOutputTarget;
  title: string;
  /** Input of the handler. It checks the input again when the job runs. */
  payload: Record<string, unknown>;
  documentType?: string | null;
  documentId?: string | null;
  createdByUserId?: string | null;
}

/** How a document can be sent. Marking it as sent needs no job. */
export type SpooledDeliveryChannel = Exclude<DocumentDeliveryChannel, 'manual'>;

/** Stored with the jobs that send documents. */
export interface DocumentSendPayload extends Record<string, unknown> {
  documentType: DeliverableDocumentType;
  channel: SpooledDeliveryChannel;
  /** The date of sending that this job has written into the document. */
  claimedAt: string;
  adminUserId: string | null;
  externalLetterId?: string;
  /** Posted in addition to an email. The email decides whether the document counts as sent. */
  supplementary?: boolean;
}
