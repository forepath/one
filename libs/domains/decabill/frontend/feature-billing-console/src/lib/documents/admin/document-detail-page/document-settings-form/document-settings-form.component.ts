import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DOCUMENT_MESSAGE_MAX_LENGTH,
  DOCUMENT_REMINDER_DAYS_MAX,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import type { DocumentSettingsDraft } from '../document-detail.model';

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
  readonly title = $localize`:@@featureDocumentsAdmin-settings:Settings`;
  readonly allowPaperLabel = $localize`:@@featureDocumentsAdmin-allowPaper:Signers may sign on paper`;
  readonly sharedLabel = $localize`:@@featureDocumentsAdmin-shared:Visible to the customer`;
  readonly expiryHint = $localize`:@@featureDocumentsAdmin-expiryHint:Empty: the default from the settings.`;
  readonly reminderHint = $localize`:@@featureDocumentsAdmin-reminderHint:Empty: no reminders.`;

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
