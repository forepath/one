import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcCollapsibleCardComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { appText } from '../../labels/app-store-catalog.labels';
import type { AppEnvField, AppInstallation, AppTemplate } from '../../types/application-store.types';
import { visibleEnvFields } from '../../utils/app-install-form.utils';

/**
 * The `.env` entries of a template: store fields, generated secrets, and advanced fields folded away. Edits the given
 * `values` in place and emits `changed`.
 */
@Component({
  selector: 'decabill-app-install-settings',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcCollapsibleCardComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './app-install-settings.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallSettingsComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly template = input.required<AppTemplate>();
  readonly values = input.required<Record<string, string>>();
  /** Installation being changed: its generated values can be generated again. */
  readonly installation = input<AppInstallation | null>(null);
  readonly regenerate = input<string[]>([]);
  /** Opens the advanced settings (a field inside needs attention). */
  readonly openAdvanced = input(false);
  readonly changed = output<void>();

  readonly t = {
    settings: $localize`:@@application-store-sectionSettings:Settings`,
    advanced: $localize`:@@application-store-sectionAdvanced:Advanced settings`,
    noSettings: $localize`:@@application-store-noSettings:This application needs no settings: everything is set automatically.`,
    generatedHint: $localize`:@@application-store-generatedHint:Leave empty to generate a random value.`,
    generatedKept: $localize`:@@application-store-generatedKept:Generated. Leave empty to keep it.`,
    regenerate: $localize`:@@application-store-regenerate:Generate a new value on save`,
  };

  text(value: Parameters<typeof appText>[0], fallback = ''): string {
    return appText(value, this.locale, fallback);
  }

  fields(): { store: AppEnvField[]; advanced: AppEnvField[] } {
    return visibleEnvFields(this.template(), this.values());
  }

  inputType(field: AppEnvField): string {
    if (field.secret || field.type === 'password') return 'password';

    if (field.type === 'integer') return 'number';

    if (field.type === 'email') return 'email';

    if (field.type === 'url') return 'url';

    return 'text';
  }

  placeholder(field: AppEnvField): string {
    if (field.generated) return this.installation() ? this.t.generatedKept : this.t.generatedHint;

    return field.defaultValue ?? '';
  }

  isRegenerating(key: string): boolean {
    return this.regenerate().includes(key);
  }

  toggleRegenerate(key: string, on: boolean): void {
    const list = this.regenerate();
    const index = list.indexOf(key);

    if (on && index < 0) list.push(key);

    if (!on && index >= 0) list.splice(index, 1);

    this.changed.emit();
  }
}
