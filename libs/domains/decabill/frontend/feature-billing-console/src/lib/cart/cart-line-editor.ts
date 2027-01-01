import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CartFacade, type CartItem } from '@forepath/decabill/frontend/data-access-billing-console';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { debounceTime, groupBy, mergeMap, Subject } from 'rxjs';

import {
  formatShopQuantityInput,
  shopMinimumQuantity,
  shopQuantityError,
  shopQuantityStep,
} from '../shop/shop-quantity.util';

import { cartLineTitle } from './cart-view.util';

/** Debounce of quantity inputs before the line is saved. */
export const CART_QUANTITY_SAVE_DEBOUNCE_MS = 500;

function withoutKey(record: Record<string, string>, key: string): Record<string, string> {
  const next = { ...record };

  delete next[key];

  return next;
}

/**
 * Editing of cart lines, shared by the cart sidebar and the checkout page: article quantities (validated, saved per
 * line after a pause), removing lines and editing plan lines in the order wizard. Create it in an injection context
 * (a component field); `items` reads the lines currently shown.
 */
export class CartLineEditor {
  private readonly facade = inject(CartFacade);
  private readonly router = inject(Router);

  /** Quantity inputs being typed (raw text per line until the line is saved). */
  readonly quantityInputs = signal<Record<string, string>>({});
  private readonly quantityChanges = new Subject<{ id: string; value: string }>();

  constructor(
    private readonly items: () => CartItem[],
    /** Runs after a plan line was sent to the order wizard (e.g. the sidebar closes in overlay mode). */
    private readonly afterEdit: () => void = () => undefined,
  ) {
    const destroyRef = inject(DestroyRef);

    // One debounced save per line: typing in one line never delays or drops another line's change.
    this.quantityChanges
      .pipe(
        groupBy((change) => change.id),
        mergeMap((changes) => changes.pipe(debounceTime(CART_QUANTITY_SAVE_DEBOUNCE_MS))),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(({ id, value }) => this.saveQuantity(id, value));

    // Saved (or rejected): the line shows the stored quantity again.
    this.facade.updateItemResult$.pipe(takeUntilDestroyed(destroyRef)).subscribe(({ id }) => {
      this.quantityInputs.update((inputs) => withoutKey(inputs, id));
    });
  }

  quantityText(item: CartItem): string {
    return this.quantityInputs()[item.id] ?? formatShopQuantityInput(item.article?.quantity ?? 0);
  }

  quantityStep(item: CartItem): string {
    return shopQuantityStep(item.article?.unit ?? '');
  }

  minimumQuantity(item: CartItem): number {
    return shopMinimumQuantity(item.article?.unit ?? '');
  }

  quantityError(item: CartItem): string | null {
    return item.article ? shopQuantityError(item.article.unit, this.quantityText(item), null, 0, item.article) : null;
  }

  onQuantityInput(item: CartItem, value: string): void {
    this.quantityInputs.update((inputs) => ({ ...inputs, [item.id]: value }));
    this.quantityChanges.next({ id: item.id, value });
  }

  remove(item: CartItem): void {
    this.facade.removeItem(item.id);
  }

  removeLabel(item: CartItem): string {
    return $localize`:@@featureCart-removeLine:Remove "${cartLineTitle(item)}:name:" from the cart`;
  }

  editLabel(item: CartItem): string {
    return $localize`:@@featureCart-editLine:Edit "${cartLineTitle(item)}:name:"`;
  }

  /** Plan lines reopen the order wizard with their configuration (Orders page). */
  edit(item: CartItem): void {
    void this.router.navigate(['/orders/subscriptions'], { queryParams: { editCartItem: item.id } });
    this.afterEdit();
  }

  private saveQuantity(id: string, value: string): void {
    const item = this.items().find((entry) => entry.id === id);

    if (!item?.article || shopQuantityError(item.article.unit, value, null, 0, item.article) !== null) {
      return;
    }

    const quantity = numberInputValue(value);

    if (quantity === null || quantity === item.article.quantity) {
      this.quantityInputs.update((inputs) => withoutKey(inputs, id));

      return;
    }

    this.facade.updateItem(id, { quantity });
  }
}
