import type { SpoolJobKind, SpoolJobStatus } from '@decabill/output-api';

/** Jobs that an access token may see. People have no such limits. */
export interface SpoolJobVisibility {
  /** Everything but sent documents. */
  kinds: SpoolJobKind[];
  /** Kinds of documents whose sending is visible. `invoice` stands for all without a permission of their own. */
  sendDocumentTypes: string[];
  /** Kinds of documents with a permission of their own, so they do not count as `invoice`. */
  ownScopeDocumentTypes: string[];
  letters: boolean;
}

export interface SpoolJobFilter {
  status?: SpoolJobStatus;
  kind?: SpoolJobKind;
  documentType?: string;
  documentId?: string;
  visibility?: SpoolJobVisibility;
  limit: number;
  offset: number;
}
