import { ChangeDetectionStrategy, Component, computed, effect, input, model, signal } from '@angular/core';
import { FpcTypeaheadSelectComponent, type FpcTypeaheadSelectSize } from '@forepath/shared/frontend/ui-components';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';

import { knownCurrencyOptions } from './currency-options';

/**
 * Currency picker: typeahead over the known ISO 4217 currencies by code or name, `currency` two-way (upper-case code).
 * The chosen currency shows as the field text (`USD US Dollar`). Without `allowEmpty` (forms that need a currency) an
 * empty value becomes EUR (unless EUR is excluded) and there is no clear button; with `allowEmpty` (filters) the clear
 * button empties the value. A stored code outside the known list is shown as it is until another one is picked.
 */
@Component({
  selector: 'framework-currency-select',
  standalone: true,
  imports: [FpcTypeaheadSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-typeahead-select
      class="d-block"
      [inputId]="inputId()"
      [listboxId]="inputId() + '-listbox'"
      [placeholder]="placeholder()"
      [ariaLabel]="ariaLabel()"
      [disabled]="disabled()"
      [required]="!allowEmpty()"
      [size]="size()"
      [clearable]="allowEmpty() || editing()"
      [query]="displayText()"
      (queryChange)="onQuery($event)"
      [open]="open()"
      (openChange)="onOpenChange($event)"
      (cleared)="clear()"
      [clearAriaLabel]="clearLabel"
      [attr.data-selected]="selectedCode() ? selectedCode() : null"
      data-testid="currency-select"
    >
      <div fpcTypeaheadSuggestions>
        @for (option of matches(); track option.code) {
          <button
            type="button"
            class="dropdown-item py-2 text-start"
            [class.active]="option.code === selectedCode()"
            (mousedown)="pick(option.code, $event)"
            [attr.data-code]="option.code"
            data-testid="currency-option"
          >
            <span class="font-monospace me-2">{{ option.code }}</span
            >{{ option.name === option.code ? '' : option.name }}
          </button>
        } @empty {
          <span class="dropdown-item-text text-body-secondary small" i18n="@@featureCurrencySelect-none"
            >No currencies found.</span
          >
        }
      </div>
    </fpc-typeahead-select>
  `,
})
export class CurrencySelectComponent {
  /** ISO 4217 code (upper-case); `''` only with `allowEmpty`. */
  readonly currency = model<string>(DEFAULT_CURRENCY);
  readonly inputId = input('currencySelect');
  readonly disabled = input(false);
  /** Filters: an empty value is allowed (clear button, placeholder). Forms: empty becomes EUR. */
  readonly allowEmpty = input(false);
  /** Codes that cannot be chosen (e.g. EUR for a rate per 1 EUR). */
  readonly excludeCodes = input<readonly string[]>([]);
  readonly placeholder = input<string | null>($localize`:@@featureCurrencySelect-placeholder:Search by code or name`);
  readonly ariaLabel = input<string | null>(null);
  readonly size = input<FpcTypeaheadSelectSize | undefined>(undefined);

  readonly clearLabel = $localize`:@@featureCurrencySelect-clearAria:Clear currency`;
  private readonly options = knownCurrencyOptions();

  readonly query = signal('');
  /** The user is typing a search (the field then shows the query instead of the chosen currency). */
  readonly editing = signal(false);
  readonly open = signal(false);

  /** Normalized current value (`''` when empty). */
  readonly selectedCode = computed(() => normalizeCurrency(this.currency(), ''));
  readonly selectedLabel = computed(() => {
    const code = this.selectedCode();

    if (!code) return '';

    return this.options.find((option) => option.code === code)?.label ?? code;
  });
  readonly displayText = computed(() => (this.editing() ? this.query() : this.selectedLabel()));
  readonly matches = computed(() => {
    const term = this.editing() ? this.query().trim().toLowerCase() : '';
    const excluded = new Set(this.excludeCodes().map((code) => normalizeCurrency(code, '')));

    return this.options.filter(
      (option) =>
        !excluded.has(option.code) &&
        (!term || option.code.toLowerCase().includes(term) || option.name.toLowerCase().includes(term)),
    );
  });

  constructor() {
    // Forms that need a currency: empty → EUR (backwards compatible default), lower-case → upper-case.
    effect(() => {
      const raw = this.currency();
      const code = this.selectedCode();

      if (!code) {
        if (!this.allowEmpty() && !this.excludeCodes().includes(DEFAULT_CURRENCY)) {
          this.currency.set(DEFAULT_CURRENCY);
        }

        return;
      }

      if (raw !== code && isKnownCurrency(code)) this.currency.set(code);
    });
  }

  onQuery(value: string): void {
    if (!this.editing()) {
      // The clear button empties the field before it reports `cleared`: not a search.
      if (!value) return;

      // Typing into the shown currency searches only for what was typed.
      const label = this.selectedLabel();

      if (label && value.startsWith(label)) value = value.slice(label.length);
    }

    this.editing.set(true);
    this.query.set(value);
  }

  onOpenChange(open: boolean): void {
    this.open.set(open);

    // Closing without a pick restores the chosen currency as field text.
    if (!open) {
      this.editing.set(false);
      this.query.set('');
    }
  }

  pick(code: string, event: Event): void {
    event.preventDefault();
    this.currency.set(code);
    this.editing.set(false);
    this.query.set('');
    this.open.set(false);
  }

  /** Clear button: removes the typed search, or (only with `allowEmpty`) the chosen currency. */
  clear(): void {
    if (!this.editing() && this.allowEmpty() && this.selectedCode()) {
      this.currency.set('');
    }

    this.editing.set(false);
    this.query.set('');
  }
}
