import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  model,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

import { FpcCheckPickerComponent, type FpcCheckPickerItem } from '../check-picker/check-picker.component';

/** One choice of an `fpc-multi-select`. */
export interface FpcMultiSelectOption {
  value: string;
  label: string;
  /** Muted second line / trailing text (e.g. a code or a short description). */
  hint?: string;
  disabled?: boolean;
}

let nextMultiSelectId = 0;

/**
 * Form control for multi-selection (DB-08a, 2026-10-29; since 2026-12-16 the PAT "Scopes" pattern): an
 * `fpc-check-picker` with select-all for the shown entries, the selected count, a search strip and a scrolling list.
 * Works with reactive / template forms (`formControlName`, `ngModel`; value = `string[]`) and as a signal model
 * (`[(value)]`). The value keeps the options' order (callers rely on it, e.g. "the first provider is primary").
 * Turn `selectAll` off where options exclude each other (e.g. a "None" entry).
 *
 * ```html
 * <fpc-form-field forId="plans" [label]="plansLabel">
 *   <fpc-multi-select controlId="plans" formControlName="planIds" [options]="planOptions()"
 *     [searchPlaceholder]="searchPlansLabel" [emptyLabel]="noPlansLabel" />
 * </fpc-form-field>
 * ```
 */
@Component({
  selector: 'fpc-multi-select',
  standalone: true,
  imports: [FpcCheckPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => FpcMultiSelectComponent), multi: true }],
  host: {
    class: 'fpc-multi-select',
    '[class.fpc-multi-select--disabled]': 'isDisabled()',
  },
  templateUrl: './multi-select.component.html',
  styleUrl: './multi-select.component.scss',
})
export class FpcMultiSelectComponent implements ControlValueAccessor {
  readonly options = input<readonly FpcMultiSelectOption[]>([]);
  /** Selected option values (two-way; also the form value). */
  readonly value = model<readonly string[]>([]);
  /** Prefix of the check ids (`<controlId>-<value>`, `<controlId>-search`, `<controlId>-all`). */
  readonly controlId = input<string>(`fpc-multi-select-${nextMultiSelectId++}`);
  readonly ariaLabel = input<string | null>(null);
  readonly searchPlaceholder = input('Search');
  /** Shown when nothing matches the search / there are no options. */
  readonly emptyLabel = input('No matches');
  /** Select-all box for the shown, enabled options. */
  readonly selectAll = input(true, { transform: booleanAttribute });
  /** Max height of the check list (scrolls beyond). */
  readonly maxHeight = input('18rem');
  readonly disabled = input(false, { transform: booleanAttribute });

  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  protected readonly items = computed<FpcCheckPickerItem[]>(() =>
    this.options().map((option) => ({
      id: option.value,
      label: option.label,
      hint: option.hint ?? null,
      disabled: option.disabled,
    })),
  );

  private onChange: (value: string[]) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  /** Adds (`on`) or removes a value, keeping the options' order. */
  toggle(value: string, on: boolean): void {
    const selected = new Set(this.value());

    if (on) selected.add(value);
    else selected.delete(value);

    this.apply([...selected]);
  }

  /** Writes a new selection back in the options' order (unknown values last). */
  apply(values: readonly string[]): void {
    const selected = new Set(values);
    const order = this.options().map((option) => option.value);
    const next = [
      ...order.filter((entry) => selected.has(entry)),
      ...[...selected].filter((entry) => !order.includes(entry)),
    ];

    this.value.set(next);
    this.onChange(next);
    this.onTouched();
  }

  writeValue(value: readonly string[] | null | undefined): void {
    this.value.set(Array.isArray(value) ? [...value] : []);
  }

  registerOnChange(fn: (value: string[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }
}
