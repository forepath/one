import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  CartFacade,
  ServiceTypesFacade,
  type CartItem,
  type CartTotals,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcPageHeaderComponent,
  FpcSidePanelComponent,
  FPC_SIDE_PANEL_OVERLAY_QUERY,
} from '@forepath/shared/frontend/ui-components';

import { PricingTotalsSummaryComponent } from '../../pricing-totals-summary/pricing-totals-summary.component';
import type {
  PricingTotalsLeadingRow,
  PricingTotalsSummary,
  PricingTotalsTrailingGroup,
} from '../../pricing-totals-summary/pricing-totals.util';
import { CartArticleThumbnailComponent } from '../cart-article-thumbnail/cart-article-thumbnail.component';
import { CartLineEditor } from '../cart-line-editor';
import {
  cartLineBadges,
  cartLineSubtitle,
  cartLineTitle,
  cartPromotionText,
  cartPlanConfigFacts,
  cartFirstPeriodLabel,
  cartLineNowNet,
  cartStartPriceRows,
  cartRecurringDueLabel,
  cartRecurringGroups,
  cartTotalDueNowLabel,
  cartTotalsLeadingRows,
  cartTotalsSummary,
  formatCartAmount,
  type CartBadge,
} from '../cart-view.util';

/** DOM id of the sidebar (`aria-controls` of the top-bar toggle). */
export const CART_PANEL_ID = 'decabill-cart-panel';

/**
 * The cart sidebar on the right (`fpc-side-panel`, same place and look as the to-dos; the two are mutually exclusive):
 * one row per line with its price due now (plans: and the recurring price), a fixed footer with the totals per
 * currency and the way to the checkout page.
 */
@Component({
  selector: 'framework-cart-panel',
  standalone: true,
  imports: [
    CartArticleThumbnailComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcPageHeaderComponent,
    FpcSidePanelComponent,
    PricingTotalsSummaryComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cart-panel.component.html',
  styleUrl: './cart-panel.component.scss',
  host: {
    class: 'cart-panel',
    'data-testid': 'cart-panel',
  },
})
export class CartPanelComponent {
  private readonly facade = inject(CartFacade);
  private readonly serviceTypesFacade = inject(ServiceTypesFacade);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  protected readonly panelId = CART_PANEL_ID;
  protected readonly panelTitle = $localize`:@@featureCart-title:Cart`;
  protected readonly closeLabel = $localize`:@@featureCart-close:Close cart`;
  protected readonly emptyCartLabel = $localize`:@@featureCart-emptyCart:Empty cart`;
  protected readonly emptyCartTitle = $localize`:@@featureCart-emptyCartTitle:Empty the cart?`;
  protected readonly emptyCartMessage = $localize`:@@featureCart-emptyCartMessage:All articles and plans are removed from the cart, including their configuration and promotion codes.`;
  protected readonly loadingLabel = $localize`:@@featureCart-loading:Loading cart`;
  protected readonly emptyTitle = $localize`:@@featureCart-emptyTitle:Your cart is empty`;
  protected readonly emptyMessage = $localize`:@@featureCart-emptyMessage:Add plans or articles from the order pages.`;
  protected readonly quantityLabel = $localize`:@@featureShop-quantity:Quantity`;

  protected readonly cart = toSignal(this.facade.cart$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  protected readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  protected readonly lastError = toSignal(this.facade.lastError$, { initialValue: null });
  protected readonly loadError = toSignal(this.facade.loadError$, { initialValue: null });
  private readonly providers = toSignal(this.serviceTypesFacade.getProviderDetails$(), { initialValue: [] });

  protected readonly items = computed(() => this.cart()?.items ?? []);
  protected readonly totals = computed(() => this.cart()?.totals ?? []);
  protected readonly canCheckout = computed(() => this.cart()?.canCheckout === true && this.items().length > 0);

  protected readonly confirmEmptyOpen = signal(false);
  /** Quantities, removing and editing of lines (shared with the checkout page). */
  private readonly lineEditor = new CartLineEditor(
    () => this.items(),
    () => this.closeWhenOverlaying(),
  );

  protected title(item: CartItem): string {
    return cartLineTitle(item);
  }

  protected promotionText(item: CartItem): string {
    return cartPromotionText(item);
  }

  protected subtitle(item: CartItem): string {
    return cartLineSubtitle(item);
  }

  protected badges(item: CartItem): CartBadge[] {
    return cartLineBadges(item);
  }

  protected configFacts(item: CartItem): string[] {
    return cartPlanConfigFacts(item, this.providers());
  }

  /** "Monthly (net)", ... for plan lines with a recurring price (shown with `recurringNet`). */
  protected readonly startPriceRows = cartStartPriceRows;
  protected readonly lineNowNet = cartLineNowNet;

  protected firstPeriodLabel(item: CartItem): string | null {
    return cartFirstPeriodLabel(item);
  }

  protected recurringDueLabel(item: CartItem): string | null {
    return cartRecurringDueLabel(item);
  }

  protected amount(value: number | null | undefined, currency: string): string {
    return formatCartAmount(value, currency);
  }

  protected summary(totals: CartTotals): PricingTotalsSummary {
    return cartTotalsSummary(totals);
  }

  protected leadingRows(totals: CartTotals): PricingTotalsLeadingRow[] {
    return cartTotalsLeadingRows(totals);
  }

  protected readonly totalDueNowLabel = cartTotalDueNowLabel();

  /** Recurring plan prices after the order (per interval: net, taxes, gross), below the total due now. */
  protected recurringGroups(totals: CartTotals): PricingTotalsTrailingGroup[] {
    return cartRecurringGroups(this.items(), totals.currency);
  }

  // ---- Lines ----

  protected quantityText(item: CartItem): string {
    return this.lineEditor.quantityText(item);
  }

  protected quantityStep(item: CartItem): string {
    return this.lineEditor.quantityStep(item);
  }

  protected minimumQuantity(item: CartItem): number {
    return this.lineEditor.minimumQuantity(item);
  }

  protected quantityError(item: CartItem): string | null {
    return this.lineEditor.quantityError(item);
  }

  protected onQuantityInput(item: CartItem, value: string): void {
    this.lineEditor.onQuantityInput(item, value);
  }

  protected remove(item: CartItem): void {
    this.lineEditor.remove(item);
  }

  protected removeLabel(item: CartItem): string {
    return this.lineEditor.removeLabel(item);
  }

  protected editLabel(item: CartItem): string {
    return this.lineEditor.editLabel(item);
  }

  protected edit(item: CartItem): void {
    this.lineEditor.edit(item);
  }

  protected checkout(): void {
    if (!this.canCheckout()) {
      return;
    }

    // The checkout page shows everything the sidebar does: it closes on every screen size.
    void this.router.navigate(['/orders/checkout']);
    this.close();
  }

  /** Empty cart: closes the sidebar and opens the order type chooser (subscriptions or goods) on the orders page. */
  protected placeOrder(): void {
    this.close();
    void this.router.navigate(['/orders/subscriptions'], { queryParams: { order: 'choose' } });
  }

  /** Removes every line (after the confirmation); the panel stays open and shows the empty state. */
  protected emptyCart(): void {
    this.confirmEmptyOpen.set(false);
    this.facade.empty();
  }

  protected close(): void {
    this.facade.close();
  }

  protected dismissError(): void {
    this.facade.clearError();
  }

  /** Overlaying the content: get out of the way after leaving for another page. */
  private closeWhenOverlaying(): void {
    if (this.document.defaultView?.matchMedia?.(FPC_SIDE_PANEL_OVERLAY_QUERY).matches) {
      this.close();
    }
  }
}
