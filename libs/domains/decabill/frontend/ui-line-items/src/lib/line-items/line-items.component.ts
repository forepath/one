import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  contentChild,
  input,
  numberAttribute,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import type { LineItemTaxOption, LineItemValue } from '../types/line-item.types';

import { LineItemDetailsDirective, LineItemEndDirective, LineItemStartDirective } from './line-items-slots.directive';

/**
 * Editor for the lines of an invoice, offer or bill: description, quantity, price and VAT rate. Everything else goes
 * into the slots. The fields write into the given lines; adding and removing lines is up to the page.
 */
@Component({
  selector: 'decabill-line-items',
  standalone: true,
  imports: [
    FormsModule,
    NgTemplateOutlet,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block' },
  templateUrl: './line-items.component.html',
})
export class LineItemsComponent<T extends LineItemValue> {
  readonly lines = input.required<readonly T[]>();
  readonly taxOptions = input.required<readonly LineItemTaxOption[]>();
  /** Start of the ids of the fields: `create` gives `createLineDesc0`. */
  readonly idPrefix = input.required<string>();
  /** With this many lines or fewer, no line can be removed. */
  readonly minLines = input(0, { transform: numberAttribute });
  /** Shows a field for the unit next to the price. */
  readonly withUnit = input(false, { transform: booleanAttribute });
  readonly descriptionRequired = input(false, { transform: booleanAttribute });

  /** Index of the line to remove. */
  readonly removed = output<number>();

  protected readonly start = contentChild(LineItemStartDirective);
  protected readonly details = contentChild(LineItemDetailsDirective);
  protected readonly end = contentChild(LineItemEndDirective);

  protected title(index: number): string {
    return $localize`:@@featureAdminOffers-lineTitle:Line ${index + 1}:position:`;
  }
}
