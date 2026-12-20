import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FpcConfirmDialogComponent } from '@forepath/shared/frontend/ui-components';

import type { UnsavedChangesPrompt } from '../unsaved-changes/unsaved-changes';

/** "Leave without saving?" confirmation of a page with an {@link UnsavedChangesPrompt}. */
@Component({
  selector: 'framework-unsaved-changes-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcConfirmDialogComponent],
  templateUrl: './unsaved-changes-dialog.component.html',
})
export class UnsavedChangesDialogComponent {
  readonly prompt = input.required<UnsavedChangesPrompt>();

  readonly title = $localize`:@@featureDocumentsUnsaved-title:Leave without saving?`;
  readonly message = $localize`:@@featureDocumentsUnsaved-message:Your changes have not been saved and will be lost.`;
  readonly leaveLabel = $localize`:@@featureDocumentsUnsaved-leave:Discard changes`;
}
