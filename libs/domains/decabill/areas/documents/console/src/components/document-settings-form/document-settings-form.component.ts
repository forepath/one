import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DOCUMENT_MESSAGE_MAX_LENGTH, DOCUMENT_REMINDER_DAYS_MAX } from '@decabill/documents-api';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import type { DocumentSettingsDraft } from '../../types/document-drafts.types';

/** Message, expiry, reminders, paper signatures and customer sharing of a document. */
@Component({
  selector: 'framework-document-settings-form',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './document-settings-form.component.html',
})
export class DocumentSettingsFormComponent {
  readonly settings = input.required<DocumentSettingsDraft>();
  readonly disabled = input(false);
  readonly settingsChange = output<DocumentSettingsDraft>();

  readonly messageMax = DOCUMENT_MESSAGE_MAX_LENGTH;
  readonly reminderMax = DOCUMENT_REMINDER_DAYS_MAX;
  readonly title = $localize`:@@documents-admin-settings:Settings`;
  readonly allowPaperLabel = $localize`:@@documents-admin-allowPaper:Signers may sign on paper`;
  readonly sharedLabel = $localize`:@@documents-admin-shared:Visible to the customer`;
  readonly expiryHint = $localize`:@@documents-admin-expiryHint:Empty: the default from the settings.`;
  readonly reminderHint = $localize`:@@documents-admin-reminderHint:Empty: no reminders.`;

  patch(patch: Partial<DocumentSettingsDraft>): void {
    this.settingsChange.emit({ ...this.settings(), ...patch });
  }

  days(value: string | number | null): number | null {
    const number = Math.round(Number(value));

    return value === '' || value === null || !Number.isFinite(number) || number < 1
      ? null
      : Math.min(this.reminderMax, number);
  }
}
