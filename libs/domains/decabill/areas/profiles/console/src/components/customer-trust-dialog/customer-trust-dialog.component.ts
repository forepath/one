import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { ProfileTrustScore, TrustScoreFactor } from '@decabill/profiles-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  getCustomerTrustLevelIconClass,
  getCustomerTrustLevelLabel,
  getCustomerTrustLevelTextClass,
} from '../../labels/profile-states.labels';

/** How far a customer is trusted, and why. */
@Component({
  selector: 'decabill-customer-trust-dialog',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
    FpcTableCellDirective,
    NgClass,
  ],
  templateUrl: './customer-trust-dialog.component.html',
  styleUrl: './customer-trust-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerTrustDialogComponent {
  readonly open = model(false);
  readonly name = input('');
  readonly detail = input<ProfileTrustScore | null>(null);
  readonly loading = input(false);
  readonly refreshing = input(false);
  readonly error = input<string | null>(null);

  readonly recompute = output<void>();

  protected readonly factorsLabel = $localize`:@@featureAdminProfiles-trustFactors:Trust factors`;
  protected readonly columns: FpcTableColumn<TrustScoreFactor>[] = [
    {
      id: 'name',
      label: $localize`:@@featureAdminProfiles-colFactor:Factor`,
      value: (factor) => factor.label,
      required: true,
      priority: 1,
    },
    {
      id: 'description',
      label: $localize`:@@featureAdminProfiles-colDescription:Description`,
      value: (factor) => factor.description,
      priority: 2,
    },
    {
      id: 'points',
      label: $localize`:@@featureAdminProfiles-colPoints:Points`,
      value: (factor) => factor.points,
      align: 'end',
      priority: 1,
    },
  ];
  protected readonly levelLabel = getCustomerTrustLevelLabel;
  protected readonly textClass = getCustomerTrustLevelTextClass;
  protected readonly iconClass = getCustomerTrustLevelIconClass;

  protected formatDate(value?: string): string {
    return value ? formatBillingDate(value, '-') : '-';
  }

  protected formatPoints(points: number): string {
    return `${points > 0 ? '+' : ''}${points}`;
  }

  protected pointsClass(points: number): string {
    if (points > 0) return 'text-success';

    return points < 0 ? 'text-danger' : 'text-secondary';
  }
}
