import type {
  DocumentLanguage,
  DocumentPartyAction,
  DocumentPartyKind,
  TemplateDefinition,
} from '@decabill/documents-api';

/** A party row of the draft editor (`email` / `name` of account parties are shown, not sent). */
export interface DocumentPartyDraft {
  kind: DocumentPartyKind;
  action: DocumentPartyAction;
  roleKey: string | null;
  userId: string;
  name: string;
  email: string;
  company: string;
  /** Postal address of an external party, one line per row. */
  address: string;
  signingOrder: number;
}

/** Settings as edited (expiry as a date input value `YYYY-MM-DD`). */
export interface DocumentSettingsDraft {
  message: string;
  expiresOn: string;
  reminderFirstDays: number | null;
  reminderIntervalDays: number | null;
  allowPaper: boolean;
  sharedWithCustomer: boolean;
}

/** What is edited on the page of a draft. */
export interface DocumentDraft {
  title: string;
  language: DocumentLanguage;
  /** Editor shape with exactly one language. */
  definition: TemplateDefinition;
  parties: DocumentPartyDraft[];
  settings: DocumentSettingsDraft;
}

/** Who signs instead of a party. */
export interface ReplacePartyForm {
  kind: DocumentPartyKind;
  userId: string;
  name: string;
  email: string;
  reason: string;
}

/** A draft in single parts, to compare it with the changes of somebody else. */
export type DocumentDraftFields = Omit<DocumentDraft, 'settings'> & DocumentSettingsDraft;
