import { Directive, inject, input, TemplateRef } from '@angular/core';

import type { LineItemSlotContext } from '../types/line-item.types';

/** Shared type help: `[decabillLineItem…Of]="lines"` tells the template which lines it gets. */
@Directive()
abstract class LineItemSlotDirective<T> {
  readonly template = inject<TemplateRef<LineItemSlotContext<T>>>(TemplateRef);
}

/** Before the description: kind of the line, the article it sells. */
@Directive({ selector: 'ng-template[decabillLineItemStart]', standalone: true })
export class LineItemStartDirective<T> extends LineItemSlotDirective<T> {
  readonly decabillLineItemStart = input<readonly T[] | ''>('');

  static ngTemplateContextGuard<T>(
    _: LineItemStartDirective<T>,
    _context: unknown,
  ): _context is LineItemSlotContext<T> {
    return true;
  }
}

/** Between description and amounts: who pays for it, for example a cost center. */
@Directive({ selector: 'ng-template[decabillLineItemDetails]', standalone: true })
export class LineItemDetailsDirective<T> extends LineItemSlotDirective<T> {
  readonly decabillLineItemDetails = input<readonly T[] | ''>('');

  static ngTemplateContextGuard<T>(
    _: LineItemDetailsDirective<T>,
    _context: unknown,
  ): _context is LineItemSlotContext<T> {
    return true;
  }
}

/** After the VAT rate: totals of the line and everything that only one product area knows. */
@Directive({ selector: 'ng-template[decabillLineItemEnd]', standalone: true })
export class LineItemEndDirective<T> extends LineItemSlotDirective<T> {
  readonly decabillLineItemEnd = input<readonly T[] | ''>('');

  static ngTemplateContextGuard<T>(_: LineItemEndDirective<T>, _context: unknown): _context is LineItemSlotContext<T> {
    return true;
  }
}
