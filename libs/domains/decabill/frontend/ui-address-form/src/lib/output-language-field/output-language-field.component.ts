import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

/**
 * Preferred language of documents and emails of a customer or employee profile. Empty = the tenant default language.
 */
@Component({
  selector: 'decabill-output-language-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, FpcFormFieldComponent, FpcFormControlComponent],
  templateUrl: './output-language-field.component.html',
})
export class OutputLanguageFieldComponent {
  /** Control id / name (unique per page). */
  readonly controlId = input('outputLanguage');
  readonly disabled = input(false);
  /** Language code, or null / '' for the default language. */
  readonly value = model<string | null>(null);

  readonly hint = $localize`:@@featureOutputLanguage-hint:Invoices, offers, letters and emails are produced in this language. Documents already issued keep their language.`;

  onChange(value: string): void {
    this.value.set(value ? value : null);
  }
}
