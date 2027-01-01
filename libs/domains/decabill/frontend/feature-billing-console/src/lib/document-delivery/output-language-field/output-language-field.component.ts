import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

/** Output languages documents and emails can be produced in (same list as the billing manager). */
export const OUTPUT_LANGUAGE_CODES = ['en', 'de'] as const;

export type OutputLanguageCode = (typeof OUTPUT_LANGUAGE_CODES)[number];

/** Output language matching the console UI locale (prefill of new profiles), `en` when the UI language has none. */
export function consoleOutputLanguage(): OutputLanguageCode {
  const primary = billingLocale().toLowerCase().split(/[-_]/)[0];

  return (OUTPUT_LANGUAGE_CODES as readonly string[]).includes(primary) ? (primary as OutputLanguageCode) : 'en';
}

/**
 * Preferred language of documents and emails of a customer or employee profile. Empty = the tenant default language.
 */
@Component({
  selector: 'framework-output-language-field',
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
