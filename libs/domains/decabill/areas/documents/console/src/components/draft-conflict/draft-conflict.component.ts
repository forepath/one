import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConflictDialogComponent,
} from '@forepath/shared/frontend/ui-components';

import { draftConflictRow } from '../../labels/draft-conflict.labels';
import type { VersionedDocumentEntry } from '../../types/draft-comparison.types';
import type { DraftComparison } from '../../utils/draft-comparison.utils';

/** Says in an editor that somebody else has changed the entry, and shows both versions. The edits stay. */
@Component({
  selector: 'framework-draft-conflict',
  imports: [FpcAlertComponent, FpcButtonComponent, FpcConflictDialogComponent],
  templateUrl: './draft-conflict.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftConflictComponent<TEntry extends VersionedDocumentEntry, TDraft, TFields extends object> {
  readonly comparison = input.required<DraftComparison<TEntry, TDraft, TFields>>();

  protected readonly rows = computed(() => {
    const comparison = this.comparison();

    return comparison.isOpen()
      ? comparison.differences().map((difference) => draftConflictRow(difference as never))
      : null;
  });
  protected readonly message = $localize`:@@documents-conflict-changed:Somebody else has changed this in the meantime. Your changes are still here.`;
}
