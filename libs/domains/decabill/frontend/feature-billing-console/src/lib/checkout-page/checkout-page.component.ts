import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  CART_CUSTOMER_NOTE_MAX_LENGTH,
  CartFacade,
  CustomerProfileFacade,
  type CustomerReferenceScope,
  ServicePlansFacade,
  ShopFacade,
  type CartItem,
  type CartPromotionConflict,
  type CartTotals,
  type CheckoutComponentResult,
  type DeliveryAddress,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
} from '@forepath/shared/frontend/ui-components';

import { CartArticleThumbnailComponent } from '../cart/cart-article-thumbnail/cart-article-thumbnail.component';
import { CartLineEditor } from '../cart/cart-line-editor';
import {
  cartLineBadges,
  cartLineSubtitle,
  cartLineTitle,
  cartPromotionText,
  cartFirstPeriodLabel,
  cartLineNowNet,
  cartStartPriceRows,
  cartRecurringDueLabel,
  cartRecurringGroups,
  cartTotalDueNowLabel,
  cartTotalsLeadingRows,
  cartTotalsSummary,
  checkoutComponentTitle,
  checkoutStatusBadge,
  formatCartAmount,
  type CartBadge,
} from '../cart/cart-view.util';
import { CustomerReferencesFieldsComponent } from '../customer-references/customer-references-fields/customer-references-fields.component';
import {
  customerReferencesFormToInput,
  customerReferencesToForm,
  emptyCustomerReferencesForm,
  isCustomerReferencesFormValid,
} from '../customer-references/customer-references.util';
import { PlanOrderTermsComponent } from '../document-terms/plan-order-terms/plan-order-terms.component';
import { isDomainPlan } from '../domain-plan.util';
import { PricingTotalsSummaryComponent } from '../pricing-totals-summary/pricing-totals-summary.component';
import type {
  PricingTotalsLeadingRow,
  PricingTotalsSummary,
  PricingTotalsTrailingGroup,
} from '../pricing-totals-summary/pricing-totals.util';
import { DeliveryAddressLinesComponent } from '../shop/delivery-address-lines/delivery-address-lines.component';
import { DeliveryAddressesModalComponent } from '../shop/delivery-addresses-modal/delivery-addresses-modal.component';

interface CheckoutResultLink {
  label: string;
  path: string;
  queryParams: Record<string, string>;
}

/** Absolute http(s) links only (the API records them with the acceptance and rejects anything else). */
function absoluteUrl(value: string | null | undefined): string | undefined {
  const url = value?.trim();

  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

/**
 * Checkout of the whole cart (`/orders/checkout`): read-only lines, the shared delivery address (when goods ship),
 * a note, one promotion code input (conflicts with codes on lines are confirmed in a dialog), the terms of the plans,
 * the totals due now, ONE legal acceptance and "Place order". Afterwards the page shows the result per component
 * (the article order, one subscription per plan line); lines that could not be placed stay in the cart.
 */
@Component({
  selector: 'framework-checkout-page',
  standalone: true,
  imports: [
    CustomerReferencesFieldsComponent,
    CartArticleThumbnailComponent,
    AsyncPipe,
    DeliveryAddressLinesComponent,
    DeliveryAddressesModalComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    PlanOrderTermsComponent,
    PricingTotalsSummaryComponent,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checkout-page.component.html',
  styleUrl: './checkout-page.component.scss',
})
export class CheckoutPageComponent implements OnInit, OnDestroy {
  private readonly cartFacade = inject(CartFacade);
  private readonly shopFacade = inject(ShopFacade);
  private readonly servicePlansFacade = inject(ServicePlansFacade);
  private readonly customerProfileFacade = inject(CustomerProfileFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  readonly pageTitle = $localize`:@@featureCart-checkoutPage:Checkout`;
  readonly quantityLabel = $localize`:@@featureShop-quantity:Quantity`;
  readonly termsUrl = this.environment.cookieConsent.urls.terms;
  readonly privacyUrl = this.environment.cookieConsent.urls.privacyPolicy;
  readonly customerNoteMaxLength = CART_CUSTOMER_NOTE_MAX_LENGTH;
  readonly codePlaceholder = $localize`:@@featurePromotions-codePlaceholder:Promotion code`;

  readonly cart = toSignal(this.cartFacade.cart$, { initialValue: null });
  readonly loading = toSignal(this.cartFacade.loading$, { initialValue: false });
  readonly loadError = toSignal(this.cartFacade.loadError$, { initialValue: null });
  readonly mutating = toSignal(this.cartFacade.mutating$, { initialValue: false });
  readonly lastError = toSignal(this.cartFacade.lastError$, { initialValue: null });
  readonly applyingCode = toSignal(this.cartFacade.applyingCode$, { initialValue: false });
  readonly checkingOut = toSignal(this.cartFacade.checkingOut$, { initialValue: false });
  readonly checkoutResult = toSignal(this.cartFacade.checkoutResult$, { initialValue: null });
  readonly checkoutError = toSignal(this.cartFacade.checkoutError$, { initialValue: null });
  readonly checkoutConflict = toSignal(this.cartFacade.checkoutConflict$, { initialValue: false });
  readonly deliveryAddresses = toSignal(this.shopFacade.deliveryAddresses$, {
    initialValue: [] as DeliveryAddress[],
  });
  readonly deliveryAddressesComplete = toSignal(this.shopFacade.deliveryAddressesComplete$, { initialValue: false });
  readonly isCustomerProfileComplete$ = this.customerProfileFacade.isCustomerProfileComplete$();
  private readonly isCustomerProfileComplete = toSignal(this.isCustomerProfileComplete$, { initialValue: false });
  private readonly customerProfile = toSignal(this.customerProfileFacade.getCustomerProfile$(), { initialValue: null });
  /** The customer requires an order reference on every order (a standing order reference counts). */
  readonly orderReferenceRequired = computed(() => {
    const profile = this.customerProfile();

    return Boolean(profile?.orderReferenceRequired && !profile.standingOrderReference?.trim());
  });
  /** The customer's references of this checkout (saved to the cart when the section loses focus). */
  readonly customerReferences = signal(emptyCustomerReferencesForm());
  readonly ownReferences: CustomerReferenceScope = { kind: 'customer' };
  readonly customerReferencesValid = computed(() =>
    isCustomerReferencesFormValid(this.customerReferences(), this.orderReferenceRequired()),
  );
  private readonly plans = toSignal(this.servicePlansFacade.getActiveServicePlans$(), {
    initialValue: [] as ServicePlanResponse[],
  });

  readonly items = computed(() => this.cart()?.items ?? []);
  /** The lines are edited right here (quantities, remove, plan configuration): the sidebar never shows on this page. */
  readonly lines = new CartLineEditor(() => this.items());
  readonly totals = computed(() => this.cart()?.totals ?? []);
  readonly requiresDeliveryAddress = computed(() => this.cart()?.requiresDeliveryAddress === true);
  /** Lines carrying a promotion code (the code can be removed per line). */
  readonly codedItems = computed(() => this.items().filter((item) => !!item.promotionCode));
  /** Plans of the cart with their terms (each plan once). */
  /** Plan of a plan line (its terms show in the line, collapsed until opened). */
  private readonly plansById = computed(() => new Map(this.plans().map((plan) => [plan.id, plan])));
  private readonly openTerms = signal<ReadonlySet<string>>(new Set());

  planFor(item: CartItem): ServicePlanResponse | null {
    return item.plan ? (this.plansById().get(item.plan.planId) ?? null) : null;
  }

  termsOpen(itemId: string): boolean {
    return this.openTerms().has(itemId);
  }

  toggleTerms(itemId: string): void {
    this.openTerms.update((open) => {
      const next = new Set(open);

      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);

      return next;
    });
  }

  readonly deliveryAddressId = signal('');
  readonly deliveryAddressesModalOpen = signal(false);
  readonly selectedDeliveryAddress = computed(
    () => this.deliveryAddresses().find((address) => address.id === this.deliveryAddressId()) ?? null,
  );
  readonly deliveryAddressReady = computed(
    () => !this.requiresDeliveryAddress() || (this.deliveryAddressesComplete() && !!this.selectedDeliveryAddress()),
  );

  readonly customerNote = signal('');
  readonly acceptLegal = signal(false);
  /** Registrations and transfers cannot be undone: confirmed on their own. */
  readonly confirmDomainOrder = signal(false);
  readonly hasDomains = computed(() => this.items().some((item) => isDomainPlan(item.plan)));
  readonly promotionCode = signal('');
  /** Lines that carry another code (dialog: keep the current codes or use the new one). */
  readonly promotionConflicts = signal<CartPromotionConflict[]>([]);
  readonly promotionConflictModalOpen = signal(false);
  private pendingCode = '';
  readonly promotionMessage = signal<{ variant: 'success' | 'info' | 'danger'; text: string } | null>(null);

  /** Lines as they were when the order was placed (names in the result view). */
  private readonly submittedItems = signal<CartItem[]>([]);

  readonly canPlaceOrder = computed(
    () =>
      this.cart()?.canCheckout === true &&
      this.items().length > 0 &&
      this.deliveryAddressReady() &&
      this.isCustomerProfileComplete() &&
      this.acceptLegal() &&
      (!this.hasDomains() || this.confirmDomainOrder()) &&
      this.customerReferencesValid() &&
      !this.checkingOut() &&
      !this.mutating(),
  );
  readonly failedComponents = computed(
    () => this.checkoutResult()?.components.filter((component) => component.status === 'failed') ?? [],
  );

  constructor() {
    // The shared address: the cart's choice, else the default address (the API uses the default for none).
    effect(() => {
      const cart = this.cart();
      const addresses = this.deliveryAddresses();

      untracked(() => {
        const preferred = cart?.deliveryAddressId ?? '';
        const valid = (id: string) => addresses.some((address) => address.id === id);

        if (preferred && valid(preferred)) {
          this.deliveryAddressId.set(preferred);
        } else if (!valid(this.deliveryAddressId())) {
          this.deliveryAddressId.set((addresses.find((address) => address.isDefault) ?? addresses[0])?.id ?? '');
        }
      });
    });

    // The note follows the stored one until the customer edits it.
    let lastStoredNote: string | null = null;

    effect(() => {
      const stored = this.cart()?.customerNote ?? '';

      untracked(() => {
        if (lastStoredNote === null || this.customerNote() === lastStoredNote) {
          this.customerNote.set(stored);
        }

        lastStoredNote = stored;
      });
    });

    // The references follow the stored ones until the customer edits them.
    let lastStoredReferences: string | null = null;

    effect(() => {
      const stored = customerReferencesToForm(this.cart()?.customerReferences);

      untracked(() => {
        const storedKey = JSON.stringify(stored);

        if (lastStoredReferences === null || JSON.stringify(this.customerReferences()) === lastStoredReferences) {
          this.customerReferences.set(stored);
        }

        lastStoredReferences = storedKey;
      });
    });

    this.cartFacade.promotionApplied$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((action) => {
      if (!('result' in action)) {
        this.promotionConflictModalOpen.set(false);
        // No code enumeration: one message for every rejected code.
        this.promotionMessage.set({
          variant: 'danger',
          text: $localize`:@@featureCart-codeInvalid:This code cannot be applied.`,
        });

        return;
      }

      const { result } = action;

      if (!result.applied && result.conflicts.length > 0) {
        this.pendingCode = result.code;
        this.promotionConflicts.set(result.conflicts);
        this.promotionConflictModalOpen.set(true);

        return;
      }

      this.promotionConflictModalOpen.set(false);
      this.promotionConflicts.set([]);

      if (!result.applied) {
        this.promotionMessage.set({
          variant: 'danger',
          text: $localize`:@@featureCart-codeInvalid:This code cannot be applied.`,
        });

        return;
      }

      this.promotionCode.set('');
      this.promotionMessage.set(
        result.limitedItemIds.length > 0
          ? {
              variant: 'info',
              text: $localize`:@@featureCart-codeLimited:The code was applied. Its usage limit does not cover every eligible line, so some lines stay without the discount.`,
            }
          : { variant: 'success', text: $localize`:@@featureCart-codeApplied:The code was applied.` },
      );
    });

    this.cartFacade.checkoutCompleted$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.acceptLegal.set(false);
      this.confirmDomainOrder.set(false);
    });
  }

  ngOnInit(): void {
    this.cartFacade.clearCheckoutResult();
    this.cartFacade.clearPromotionResult();
    this.cartFacade.setPageActive(true);
    this.shopFacade.loadDeliveryAddresses();
    this.servicePlansFacade.loadServicePlans();
  }

  ngOnDestroy(): void {
    this.cartFacade.setPageActive(false);
    this.cartFacade.clearCheckoutResult();
  }

  // ---- Lines ----

  title(item: CartItem): string {
    return cartLineTitle(item);
  }

  promotionText(item: CartItem): string {
    return cartPromotionText(item);
  }

  subtitle(item: CartItem): string {
    return cartLineSubtitle(item);
  }

  badges(item: CartItem): CartBadge[] {
    return cartLineBadges(item);
  }

  readonly startPriceRows = cartStartPriceRows;
  readonly lineNowNet = cartLineNowNet;

  /** "Monthly (net)", ... for plan lines with a recurring price (shown with `recurringNet`). */
  firstPeriodLabel(item: CartItem): string | null {
    return cartFirstPeriodLabel(item);
  }

  recurringDueLabel(item: CartItem): string | null {
    return cartRecurringDueLabel(item);
  }

  amount(value: number | null | undefined, currency: string): string {
    return formatCartAmount(value, currency);
  }

  summary(totals: CartTotals): PricingTotalsSummary {
    return cartTotalsSummary(totals);
  }

  leadingRows(totals: CartTotals): PricingTotalsLeadingRow[] {
    return cartTotalsLeadingRows(totals);
  }

  readonly totalDueNowLabel = cartTotalDueNowLabel();

  /** Recurring plan prices after the order (per interval: net, taxes, gross), below the total due now. */
  recurringGroups(totals: CartTotals): PricingTotalsTrailingGroup[] {
    return cartRecurringGroups(this.items(), totals.currency);
  }

  // ---- Delivery address and note ----

  addressOptionLabel(address: DeliveryAddress): string {
    const title = address.label?.trim() || address.recipientName;
    const place = [address.postalCode, address.city].filter((part) => part?.trim()).join(' ');

    return place ? `${title} (${place})` : title;
  }

  onDeliveryAddressChange(id: string): void {
    this.deliveryAddressId.set(id);

    if (id && id !== this.cart()?.deliveryAddressId) {
      this.cartFacade.updateCart({ deliveryAddressId: id });
    }
  }

  openDeliveryAddresses(): void {
    this.deliveryAddressesModalOpen.set(true);
  }

  /** Saved when the note field loses focus (and only when it changed). */
  saveCustomerNote(): void {
    const note = this.customerNote().trim();
    const stored = this.cart()?.customerNote ?? '';

    if (note === stored.trim()) {
      return;
    }

    this.cartFacade.updateCart({ customerNote: note.length > 0 ? note : null });
  }

  /** Saved when the references section loses focus (only when changed and valid). */
  saveCustomerReferences(): void {
    const input = customerReferencesFormToInput(this.customerReferences());
    const stored = customerReferencesFormToInput(customerReferencesToForm(this.cart()?.customerReferences));

    if (JSON.stringify(input) === JSON.stringify(stored) || !isCustomerReferencesFormValid(this.customerReferences())) {
      return;
    }

    this.cartFacade.updateCart({ customerReferences: input });
  }

  // ---- Promotion code ----

  applyCode(): void {
    const code = this.promotionCode().trim();

    if (!code || this.applyingCode()) {
      return;
    }

    this.promotionMessage.set(null);
    this.cartFacade.applyCode(code);
  }

  resolveConflicts(resolution: 'keep_existing' | 'replace'): void {
    if (!this.pendingCode) {
      return;
    }

    this.cartFacade.applyCode(this.pendingCode, resolution);
  }

  cancelConflicts(): void {
    this.promotionConflictModalOpen.set(false);
    this.promotionConflicts.set([]);
    this.pendingCode = '';
  }

  conflictLineTitle(conflict: CartPromotionConflict): string {
    const item = this.items().find((entry) => entry.id === conflict.itemId);

    return item ? this.title(item) : conflict.itemId;
  }

  pendingCodeLabel(): string {
    return this.pendingCode;
  }

  removeCode(item: CartItem): void {
    this.cartFacade.removeCode(item.id);
  }

  removeCodeLabel(item: CartItem): string {
    return $localize`:@@featureCart-removeCode:Remove the code from "${this.title(item)}:name:"`;
  }

  // ---- Place order ----

  placeOrder(): void {
    const cart = this.cart();

    if (!cart || !this.canPlaceOrder()) {
      return;
    }

    this.submittedItems.set(cart.items);
    this.cartFacade.checkout({
      revision: cart.revision,
      acceptLegal: true,
      ...(this.hasDomains() ? { confirmDomainOrder: this.confirmDomainOrder() } : {}),
      termsUrl: absoluteUrl(this.termsUrl),
      privacyUrl: absoluteUrl(this.privacyUrl),
    });
  }

  // ---- Result ----

  componentTitle(component: CheckoutComponentResult): string {
    return checkoutComponentTitle(component);
  }

  componentBadge(component: CheckoutComponentResult): CartBadge {
    return checkoutStatusBadge(component.status);
  }

  componentItemTitles(component: CheckoutComponentResult): string[] {
    const items = [...this.submittedItems(), ...this.items()];

    return component.cartItemIds
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is CartItem => !!item)
      .map((item) => this.title(item));
  }

  /** Where the placed component is listed (article orders open filtered to the order number). */
  /** Title of a result's icon action: where it leads ("Show in Subscriptions"). */
  componentLinkLabel(link: CheckoutResultLink): string {
    return $localize`:@@featureCart-resultShowIn:Show in ${link.label}:page:`;
  }

  componentLink(component: CheckoutComponentResult): CheckoutResultLink | null {
    if (component.status === 'failed') {
      return null;
    }

    if (component.kind === 'article_order') {
      return component.articleOrderId
        ? {
            label: $localize`:@@featureCart-resultOpenArticleOrders:Goods`,
            path: '/orders/articles',
            queryParams: component.articleOrderNumber ? { 'ao-q': component.articleOrderNumber } : {},
          }
        : null;
    }

    return component.subscriptionId
      ? {
          label: $localize`:@@featureCart-resultOpenSubscriptions:Subscriptions`,
          path: '/orders/subscriptions',
          queryParams: {},
        }
      : null;
  }

  openComponent(link: CheckoutResultLink): void {
    void this.router.navigate([link.path], { queryParams: link.queryParams });
  }

  goTo(path: string): void {
    void this.router.navigate([path]);
  }

  /** Back to the checkout of the lines that were not placed (they stayed in the cart). */
  backToCart(): void {
    this.cartFacade.clearCheckoutResult();
  }
}
