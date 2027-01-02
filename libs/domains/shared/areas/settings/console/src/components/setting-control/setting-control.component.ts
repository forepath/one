import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SettingStateView } from '@forepath/settings-api';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';
import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

import { MAX_SELECT_OPTIONS } from '../../constants/settings.constants';
import { toOptionText } from '../../utils/setting-text.utils';
import { SettingImageComponent } from '../setting-image/setting-image.component';
import { SettingsEnumTypeaheadComponent } from '../settings-enum-typeahead/settings-enum-typeahead.component';

const INPUT_TYPES: Partial<Record<SettingStateView['type'], string>> = {
  secret: 'password',
  integer: 'number',
  number: 'number',
  email: 'email',
  url: 'url',
};
const STEPS: Partial<Record<SettingStateView['type'], string>> = { integer: '1', number: 'any' };
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/** The field that fits the type of a setting. */
@Component({
  selector: 'shared-setting-control',
  imports: [FormsModule, FpcFormControlComponent, SettingImageComponent, SettingsEnumTypeaheadComponent],
  templateUrl: './setting-control.component.html',
  styleUrl: './setting-control.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingControlComponent {
  readonly setting = input.required<SettingStateView>();
  readonly value = input.required<string>();
  readonly label = input<SettingLabel | null>(null);
  readonly edited = output<string>();
  readonly confirmed = output<void>();
  /** Why an input cannot be used. */
  readonly refused = output<string>();

  protected readonly controlId = computed(() => `setting-${this.setting().key}`);
  protected readonly inputType = computed(() => INPUT_TYPES[this.setting().type] ?? 'text');
  protected readonly step = computed(() => STEPS[this.setting().type] ?? null);
  protected readonly isSearchable = computed(() => (this.setting().options?.length ?? 0) > MAX_SELECT_OPTIONS);
  /** A value from before that is no option any more stays visible. */
  protected readonly options = computed(() => {
    const options = this.setting().options ?? [];

    return options.includes(this.value()) ? options : [this.value(), ...options];
  });
  protected readonly placeholder = computed(() => {
    const { sensitive, hasOverride, defaultValue } = this.setting();

    if (!sensitive) return defaultValue ?? null;

    return hasOverride
      ? $localize`:@@featureSettings-secretReplace:Configured. Enter a new value to replace it`
      : $localize`:@@featureSettings-secretEnter:Enter a value to override`;
  });
  /** The color picker of the browser cannot be empty. */
  protected readonly pickerColor = computed(
    () =>
      [this.value(), this.setting().defaultValue ?? ''].find((color) => COLOR_PATTERN.test(color))?.toLowerCase() ??
      '#000000',
  );

  protected readonly toOptionText = (option: string): string => toOptionText(option, this.label() ?? undefined);

  protected pickColor({ target }: Event): void {
    this.edited.emit((target as HTMLInputElement).value);
  }
}
