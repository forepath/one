import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FpcTypeaheadSelectComponent } from '@forepath/shared/frontend/ui-components';

import type { CatalogSearchStore } from './catalog-search.store';

/** Field that searches a catalog and reports what was chosen. */
@Component({
  selector: 'opencode-catalog-typeahead',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcTypeaheadSelectComponent],
  templateUrl: './catalog-typeahead.component.html',
})
export class CatalogTypeaheadComponent<Item, Field extends string> {
  readonly search = input.required<CatalogSearchStore<Item, Field>>();
  /** What the field is for. Each one keeps its own text. */
  readonly field = input.required<Field>();
  readonly inputId = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly picked = output<Item>();

  protected pick(item: Item, event: Event): void {
    // Keeps the focus in the field.
    event.preventDefault();
    this.search().clear(this.field());
    this.picked.emit(item);
  }
}
