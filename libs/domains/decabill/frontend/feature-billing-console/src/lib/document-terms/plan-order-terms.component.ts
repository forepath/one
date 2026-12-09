import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ServicePlanResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import { getBillingIntervalDurationLabel } from '../billing-status-labels';

import { DocumentTermsSummaryComponent } from './document-terms-summary.component';

/**
 * What a customer accepts when ordering a plan: automatic daily price adjustment, payment and delivery terms and the
 * statutory withdrawal policy (checkout page, one block per plan of the cart).
 */
@Component({
  selector: 'framework-plan-order-terms',
  standalone: true,
  imports: [DocumentTermsSummaryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let current = plan();
    @if (current.autoRecalculatePriceDaily === true && current.withdrawalPolicy) {
      <div class="p-3 bg-body border rounded">
        <h6 class="mb-2" i18n="@@featureSubscriptions-autoRecalculatePriceDailyTitle">Automatic price adjustment</h6>
        <p class="text-body-secondary small mb-2" i18n="@@featureSubscriptions-autoRecalculatePriceDailyIntro">
          This plan may have its price adjusted automatically each day based on the provider catalog.
        </p>
        <p class="text-body-secondary small mb-2" i18n="@@featureSubscriptions-autoRecalculatePriceDailyEmail">
          You will receive an email if the price changes.
        </p>
        <p class="text-body-secondary small mb-0">
          <span i18n="@@featureSubscriptions-autoRecalculatePriceDailyWithdrawalPrefix">From then on, you have</span>
          <strong class="mx-1">{{ current.withdrawalPolicy.periodDays }}</strong>
          <span i18n="@@featureSubscriptions-autoRecalculatePriceDailyWithdrawalSuffix"
            >days to withdraw without negative impact.</span
          >
        </p>
      </div>
    }
    @if (current.effectiveDocumentTerms; as documentTerms) {
      <div class="p-3 bg-body border rounded small" data-testid="order-document-terms">
        <h6 class="mb-2" i18n="@@featureSubscriptions-documentTermsTitle">Payment and delivery terms</h6>
        <framework-document-terms-summary [terms]="documentTerms" layout="inline" />
      </div>
    }
    @if (current.withdrawalPolicy) {
      <div class="p-3 bg-body border rounded" data-testid="order-withdrawal-policy">
        <h6 class="mb-2" i18n="@@featureSubscriptions-withdrawalPolicyTitle">Statutory withdrawal</h6>
        <div class="text-body-secondary small">
          <span i18n="@@featureSubscriptions-withdrawalPeriodDays">Withdrawal period</span>
          <strong class="ms-2">{{ periodLabel(current.withdrawalPolicy.periodDays) }}</strong>
        </div>
        @if (current.withdrawalPolicy.allowedAfterProvisioning) {
          <p class="text-body-secondary small mb-0 mt-2" i18n="@@featureSubscriptions-withdrawalAfterProvisioning">
            You may withdraw within the statutory period, even after the service is provisioned. Refunds for unused time
            are calculated on a pro-rata basis.
          </p>
        } @else {
          <p class="text-body-secondary small mb-0 mt-2" i18n="@@featureSubscriptions-withdrawalBeforeProvisioningOnly">
            Statutory withdrawal is only available before the service is provisioned.
          </p>
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
    `,
  ],
})
export class PlanOrderTermsComponent {
  readonly plan = input.required<ServicePlanResponse>();

  protected periodLabel(days: number): string {
    return getBillingIntervalDurationLabel(days, 'day');
  }
}
