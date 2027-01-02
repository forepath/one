import type {
  AdminDocumentParty,
  DocumentLanguage,
  DocumentPartyAction,
  DocumentPartyKind,
} from '@decabill/documents-api';

/** A published version as listed (templates and building blocks). */
export interface DocumentVersionRow {
  id: string;
  number: string;
  version: number;
  languages: DocumentLanguage[];
  publishedAt: string;
}

/** One table row: a draft party (editable) or a party of a sent document (with its signing progress). */
export interface DocumentPartyRow {
  id: string;
  /** Position in the draft list (draft rows only, else -1). */
  index: number;
  kind: DocumentPartyKind;
  action: DocumentPartyAction;
  roleLabel: string;
  name: string;
  email: string;
  company: string;
  signingOrder: number;
  /** The sent party (null for draft rows). */
  party: AdminDocumentParty | null;
}

/** One event of the log, with its party, actor, readable details and (signatures) the key fingerprint. */
export interface DocumentActivityRow {
  id: string;
  createdAt: string;
  event: string;
  party: string;
  actor: string;
  details: string;
  fingerprint: string;
}
