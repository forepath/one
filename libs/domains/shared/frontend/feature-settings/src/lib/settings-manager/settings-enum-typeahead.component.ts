import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';

/** Enum settings with more options than this render as a typeahead instead of a plain select. */
export const SETTINGS_ENUM_TYPEAHEAD_THRESHOLD = 20;

/**
 * Typeahead for long `enum` settings (e.g. currencies): search by value or label, the chosen option shows as the field
 * text. The clear button only clears a typed search (an enum always keeps one of its options; reset removes the
 * override). A value outside the options (older override) is shown as it is until another option is picked.
 */
@Component({
  selector: 'shared-settings-enum-typeahead',
  standalone: true,
  imports: [FpcTypeaheadSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-typeahead-select
      class="d-block"
      size="sm"
      [inputId]="inputId()"
      [listboxId]="inputId() + '-listbox'"
      [placeholder]="placeholder()"
      [clearable]="editing()"
      [query]="displayText()"
      (queryChange)="onQuery($event)"
      [open]="open()"
      (openChange)="onOpenChange($event)"
      (cleared)="clearSearch()"
      [clearAriaLabel]="clearLabel"
      [attr.data-testid]="'setting-typeahead-' + inputId()"
    >
      <div fpcTypeaheadSuggestions>
        @for (option of matches(); track option.value) {
          <button
            type="button"
            class="dropdown-item py-2 text-start"
            [class.active]="option.value === value()"
            (mousedown)="pick(option.value, $event)"
            [attr.data-value]="option.value"
            data-testid="setting-typeahead-option"
          >
            {{ option.label }}
          </button>
        } @empty {
          <span class="dropdown-item-text text-body-secondary small" i18n="@@featureSettings-typeaheadNone"
            >No matching values.</span
          >
        }
      </div>
    </fpc-typeahead-select>
  `,
})
export class SettingsEnumTypeaheadComponent {
  readonly inputId = input.required<string>();
  readonly options = input.required<readonly string[]>();
  readonly value = input('');
  /** Display text of an option (defaults to the option itself). */
  readonly optionLabel = input<((option: string) => string) | null>(null);
  readonly placeholder = input<string | null>(null);
  readonly valueChange = output<string>();

  readonly clearLabel = $localize`:@@featureSettings-typeaheadClear:Clear search`;
  readonly query = signal('');
  readonly editing = signal(false);
  readonly open = signal(false);

  private readonly labelled = computed(() => {
    const label = this.optionLabel() ?? ((option: string) => option);

    return this.options().map((value) => ({ value, label: label(value) }));
  });
  readonly selectedLabel = computed(() => {
    const value = this.value();

    if (!value) return '';

    return this.labelled().find((option) => option.value === value)?.label ?? value;
  });
  readonly displayText = computed(() => (this.editing() ? this.query() : this.selectedLabel()));
  readonly matches = computed(() => {
    const term = this.editing() ? this.query().trim().toLowerCase() : '';

    return this.labelled().filter(
      (option) => !term || option.value.toLowerCase().includes(term) || option.label.toLowerCase().includes(term),
    );
  });

  onQuery(value: string): void {
    if (!this.editing()) {
      // The clear button empties the field before it reports `cleared`: not a search.
      if (!value) return;

      const label = this.selectedLabel();

      if (label && value.startsWith(label)) value = value.slice(label.length);
    }

    this.editing.set(true);
    this.query.set(value);
  }

  onOpenChange(open: boolean): void {
    this.open.set(open);

    if (!open) this.clearSearch();
  }

  pick(value: string, event: Event): void {
    event.preventDefault();
    this.valueChange.emit(value);
    this.clearSearch();
    this.open.set(false);
  }

  clearSearch(): void {
    this.editing.set(false);
    this.query.set('');
  }
}
