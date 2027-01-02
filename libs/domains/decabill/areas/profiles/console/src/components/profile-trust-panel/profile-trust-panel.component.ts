import { DatePipe, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { CustomerTrustLevel, ProfileTrustScore, TrustScoreFactor } from '@decabill/profiles-api';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { getCustomerTrustLevelLabel } from '../../labels/profile-states.labels';
import { getCustomerTrustLevelIconClass, getCustomerTrustLevelTextClass } from '../../labels/profile-states.labels';
import { profileTrustFactorCount, profileTrustFactorLabel } from '../../labels/profile-trust.labels';

/**
 * Trust score of a profile (any kind, same scale): score, traffic light, level, and the factor breakdown with
 * localized factor labels. Recompute is an action of the page (panel header).
 */
@Component({
  selector: 'decabill-profile-trust-panel',
  standalone: true,
  imports: [NgClass, DatePipe, FpcDataTableComponent, FpcEmptyStateComponent, FpcTableCellDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-trust-panel.component.html',
  styleUrl: './profile-trust-panel.component.scss',
})
export class ProfileTrustPanelComponent {
  readonly detail = input<ProfileTrustScore | null>(null);
  readonly loading = input(false);
  /** Compact: score and the factors with the largest impact only (overview tab). */
  readonly compact = input(false);

  readonly lights: readonly CustomerTrustLevel[] = ['green', 'yellow', 'red'];
  readonly factorsLabel = $localize`:@@featureProfileTrust-factors:Trust factors`;
  readonly columns: FpcTableColumn<TrustScoreFactor>[] = [
    {
      id: 'label',
      label: $localize`:@@featureProfileTrust-colFactor:Factor`,
      value: (row) => profileTrustFactorLabel(row),
      required: true,
    },
    {
      id: 'count',
      label: $localize`:@@featureProfileTrust-colCount:Count`,
      value: (row) => profileTrustFactorCount(row) ?? '',
      align: 'end',
      width: '6rem',
      priority: 3,
    },
    {
      id: 'points',
      label: $localize`:@@featureProfileTrust-colPoints:Points`,
      value: (row) => row.points,
      align: 'end',
      width: '6rem',
      // The panel is narrow (stacked cards below 36rem): priority 1 keeps the points on the card.
      priority: 1,
    },
  ];

  /** Overview: base score hidden, strongest effects first, at most five. */
  readonly factors = computed(() => {
    const factors = this.detail()?.factors ?? [];

    if (!this.compact()) return factors;

    return factors
      .filter((factor) => factor.id !== 'base_score')
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
      .slice(0, 5);
  });

  /** Factors have no own id field per row instance: the factor id is unique within one breakdown. */
  readonly factorId = (row: TrustScoreFactor): string => row.id;

  levelLabel(level: CustomerTrustLevel | null | undefined): string {
    return getCustomerTrustLevelLabel(level);
  }

  levelTextClass(level: CustomerTrustLevel | null | undefined): string {
    return getCustomerTrustLevelTextClass(level);
  }

  levelIconClass(level: CustomerTrustLevel | null | undefined): string {
    return getCustomerTrustLevelIconClass(level);
  }

  pointsClass(points: number): string {
    return points > 0 ? 'text-success' : points < 0 ? 'text-danger' : 'text-body-secondary';
  }

  formatPoints(points: number): string {
    return `${points > 0 ? '+' : ''}${points}`;
  }
}
