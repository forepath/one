import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { OfferLineResponse } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcMoneyPipe } from '@forepath/shared/frontend/ui-components';

/** Setup fee and first price of an offered plan line (net), which its regular price does not contain. */
@Component({
  selector: 'framework-offer-line-start-prices',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcMoneyPipe],
  templateUrl: './offer-line-start-prices.component.html',
})
export class OfferLineStartPricesComponent {
  readonly line = input.required<Pick<OfferLineResponse, 'pricingSnapshot'>>();
  readonly currency = input.required<string>();

  readonly prices = computed(() => {
    const snapshot = this.line().pricingSnapshot;
    const setup = Number(snapshot?.['setupNet'] ?? 0);
    const first = snapshot?.['firstPeriodPriceNet'];
    const setupNet = setup > 0 ? setup : null;
    const firstPeriodNet = typeof first === 'number' ? first : null;

    return setupNet === null && firstPeriodNet === null ? null : { setupNet, firstPeriodNet };
  });
}
