import { computed, signal } from '@angular/core';
import { applyMyChanges, findDifferences } from '@forepath/shared/frontend/util-versions';

import type { DraftBasis, DraftComparisonOptions, VersionedDocumentEntry } from '../types/draft-comparison.types';

/**
 * Compares the edits of a page with what is saved. Somebody else may change the same entry meanwhile: the edits stay,
 * and the person decides what happens with them.
 */
export class DraftComparison<TEntry extends VersionedDocumentEntry, TDraft, TFields extends object> {
  private readonly basis = signal<DraftBasis<TFields> | null>(null);
  private readonly currentFields = computed(() => {
    const entry = this.options.entry();

    return entry && this.options.fieldsOf(this.options.draftOf(entry));
  });
  private readonly isBasisCurrent = computed(
    () => JSON.stringify(this.basis()?.fields) === JSON.stringify(this.currentFields()),
  );

  /** Whether the dialog with both versions is open. */
  readonly isOpen = signal(false);
  readonly isDirty = computed(() => {
    const draft = this.options.draft();

    return !!draft && JSON.stringify(draft) !== (this.basis()?.snapshot ?? '');
  });
  /** Somebody else has changed the entry since the edits began. */
  readonly isOutdated = computed(() => {
    const basis = this.basis();
    const entry = this.options.entry();

    return (
      !!basis && !!entry && !this.options.saving() && entry.entryVersion !== basis.version && !this.isBasisCurrent()
    );
  });
  /** To send with the changes. */
  readonly version = computed(() => {
    const entry = this.options.entry();

    return entry && this.isBasisCurrent() ? entry.entryVersion : (this.basis()?.version ?? '');
  });
  readonly differences = computed(() => {
    const basis = this.basis();
    const draft = this.options.draft();
    const current = this.currentFields();

    if (!basis || !draft || !current) return [];

    const fields = Object.keys(current) as (keyof TFields & string)[];

    return findDifferences<TFields>(basis.fields, this.options.fieldsOf(draft), current, fields);
  });

  constructor(private readonly options: DraftComparisonOptions<TEntry, TDraft, TFields>) {}

  /** Starts with the saved entry. */
  start(entry: TEntry): TDraft {
    const draft = this.options.draftOf(entry);

    this.options.draft.set(draft);
    this.keep(entry, JSON.stringify(draft));

    return draft;
  }

  /** The edits in `snapshot` are saved now. */
  markSaved(snapshot: string): void {
    const entry = this.options.entry();

    if (entry) this.keep(entry, snapshot);
  }

  /** Nothing is saved here. The next save then knows the changes of the other person. */
  applyMine(): void {
    const entry = this.options.entry();
    const draft = this.options.draft();
    const current = this.currentFields();

    if (!entry || !draft || !current) return;

    const merged = this.options.fromFields(applyMyChanges(current, this.differences()), draft);

    this.start(entry);
    this.options.draft.set(merged);
  }

  discardMine(): void {
    const entry = this.options.entry();

    if (entry) this.start(entry);
  }

  private keep(entry: TEntry, snapshot: string): void {
    this.basis.set({
      snapshot,
      version: entry.entryVersion,
      fields: this.options.fieldsOf(this.options.draftOf(entry)),
    });
    this.isOpen.set(false);
  }
}
