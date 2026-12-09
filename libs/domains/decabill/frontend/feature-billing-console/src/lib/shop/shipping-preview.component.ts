import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ShopService, type ShippingPreview } from '@forepath/decabill/frontend/data-access-billing-console';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { getCountryDisplayName } from '../billing-country-options';
import { formatBillingMoney } from '../billing-format';
import { numberInputValue } from '../optional-number-input.util';

/**
 * Shipping in the order flow, before anything is ordered: to the delivery address of the cart (else the default one),
 * in the customer's currency. `terms` describes the zone (from, free from); `quote` shows the charge of an article
 * (with the goods already in the cart, they ship as one order) or of a plan that ships goods. Hidden when the tenant
 * does not charge shipping.
 */
@Component({
  selector: 'framework-shipping-preview',
  standalone: true,
  // Without a message the element takes no room (no gap or margin in flex columns).
  host: { '[class.d-none]': '!text()', '[class.d-block]': '!!text()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (text(); as message) {
      <p
        class="small mb-0"
        [class.text-body-secondary]="!blocked()"
        [class.text-danger]="blocked()"
        data-testid="shipping-preview"
      >
        <i
          class="bi me-1"
          [class.bi-truck]="!blocked()"
          [class.bi-exclamation-circle]="blocked()"
          aria-hidden="true"
        ></i
        >{{ message }}
      </p>
    }
  `,
})
export class ShippingPreviewComponent {
  private readonly shopService = inject(ShopService);
  private readonly destroyRef = inject(DestroyRef);

  /** `terms`: the zone's prices (catalog); `quote`: the charge of the article or plan. */
  readonly mode = input<'terms' | 'quote'>('quote');
  readonly articleId = input<string | null>(null);
  /** Article quantity as typed (string or number). */
  readonly quantity = input<string | number | null>(null);
  readonly planId = input<string | null>(null);

  /**
   * The charge is a row of the surrounding totals (plan wizard): the component then only explains what blocks or is
   * missing (no address, cannot be shipped).
   */
  readonly chargeInTotals = input(false);

  /** The goods cannot be shipped to the address (the order would be blocked). */
  readonly unavailableChange = output<boolean>();
  /** The latest preview (null while loading or when it failed). */
  readonly previewChange = output<ShippingPreview | null>();

  readonly preview = signal<ShippingPreview | null>(null);
  readonly blocked = computed(() => this.preview()?.status === 'unavailable');

  constructor() {
    const params = computed(() => ({
      articleId: this.articleId() ?? undefined,
      quantity: this.articleId() ? (numberInputValue(this.quantity()) ?? 1) : undefined,
      planId: this.planId() ?? undefined,
    }));

    toObservable(params)
      .pipe(
        map((value) => JSON.stringify(value)),
        distinctUntilChanged(),
        debounceTime(300),
        switchMap((key) => this.shopService.getShippingPreview(JSON.parse(key)).pipe(catchError(() => of(null)))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((preview) => this.preview.set(preview));

    effect(() => this.unavailableChange.emit(this.blocked()));
    effect(() => this.previewChange.emit(this.preview()));
  }

  readonly text = computed((): string | null => {
    const preview = this.preview();

    if (!preview || preview.status === 'not_configured') {
      return null;
    }

    if (preview.status === 'no_address') {
      return $localize`:@@featureShippingPreview-noAddress:Shipping is calculated with your delivery address.`;
    }

    const country = getCountryDisplayName(preview.country);

    if (preview.status === 'unavailable') {
      return preview.reason === 'weight'
        ? $localize`:@@featureShippingPreview-tooHeavy:Too heavy to be shipped to ${country}:country:.`
        : preview.reason === 'currency'
          ? $localize`:@@featureShippingPreview-noCurrency:Shipping to ${country}:country: cannot be priced in your currency right now.`
          : $localize`:@@featureShippingPreview-noCountry:We do not ship goods to ${country}:country:.`;
    }

    if (this.chargeInTotals() && this.mode() === 'quote') {
      return null;
    }

    const money = (amount: number) => formatBillingMoney(amount, preview.currency);
    const freeFrom = preview.freeFromNet === null ? null : money(preview.freeFromNet);

    if (this.mode() === 'terms') {
      const from = preview.fromNet === null ? null : money(preview.fromNet);

      if (from === null) {
        return null;
      }

      return freeFrom
        ? $localize`:@@featureShippingPreview-termsFree:Shipping to ${country}:country: from ${from}:from: (net), free from ${freeFrom}:freeFrom: (net).`
        : $localize`:@@featureShippingPreview-terms:Shipping to ${country}:country: from ${from}:from: (net).`;
    }

    if (preview.status === 'free') {
      return $localize`:@@featureShippingPreview-free:Free shipping to ${country}:country:.`;
    }

    const charge = money(preview.net);
    const base = preview.includesCart
      ? $localize`:@@featureShippingPreview-chargeWithCart:Shipping to ${country}:country:, together with your cart: ${charge}:amount: (net).`
      : $localize`:@@featureShippingPreview-charge:Shipping to ${country}:country:: ${charge}:amount: (net).`;

    return preview.missingForFreeNet !== null && preview.missingForFreeNet > 0
      ? `${base} ${$localize`:@@featureShippingPreview-missingForFree:Free shipping from ${money(preview.missingForFreeNet)}:missing: more.`}`
      : base;
  });
}
