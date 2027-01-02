import type { Signal, WritableSignal } from '@angular/core';

/** An entry as the server returns it, with its version against overwriting. */
export interface VersionedDocumentEntry {
  entryVersion: string;
}

export interface DraftComparisonOptions<TEntry extends VersionedDocumentEntry, TDraft, TFields extends object> {
  draft: WritableSignal<TDraft | null>;
  /** The entry as the server returned it last. */
  entry: Signal<TEntry | null>;
  saving: Signal<boolean>;
  draftOf: (entry: TEntry) => TDraft;
  /** What is compared one by one. */
  fieldsOf: (draft: TDraft) => TFields;
  fromFields: (fields: TFields, draft: TDraft) => TDraft;
}

/** Basis of the edits. */
export interface DraftBasis<TFields> {
  snapshot: string;
  version: string;
  fields: TFields;
}
