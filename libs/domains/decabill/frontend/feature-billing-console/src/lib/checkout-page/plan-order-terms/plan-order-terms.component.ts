import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ServicePlanResponse } from '@forepath/decabill/frontend/data-access-billing-console';

import { getBillingIntervalDurationLabel } from '../../billing-status-labels';
import { DocumentTermsSummaryDirective } from '../../documents/directives/document-terms-summary.directive';

/**
 * What a customer accepts when ordering a plan: automatic daily price adjustment, payment and delivery terms and the
 * statutory withdrawal policy (checkout page, one block per plan of the cart).
 */
@Component({
  selector: 'framework-plan-order-terms',
  standalone: true,
  imports: [DocumentTermsSummaryDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plan-order-terms.component.html',
  styleUrl: './plan-order-terms.component.scss',
})
export class PlanOrderTermsComponent {
  readonly plan = input.required<ServicePlanResponse>();

  protected periodLabel(days: number): string {
    return getBillingIntervalDurationLabel(days, 'day');
  }
}
