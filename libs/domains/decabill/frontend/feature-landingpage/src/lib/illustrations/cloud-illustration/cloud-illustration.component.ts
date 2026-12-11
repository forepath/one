import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  LANDING_PRICE_EN,
  LandingPricePipe,
  SharedAppIllustrationComponent,
} from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcProgressComponent,
  FpcSummaryCardComponent,
} from '@forepath/shared/frontend/ui-components';

/** Cloud scene: the managed administration overview, a platform update applied for you and a billing run. */
@Component({
  selector: 'framework-portal-cloud-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    LandingPricePipe,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcProgressComponent,
    FpcSummaryCardComponent,
  ],
  templateUrl: './cloud-illustration.component.html',
  styleUrl: './cloud-illustration.component.scss',
})
export class CloudIllustrationComponent {
  /** English mock screen: `€1,240.00` on every page language, converted into the visitor's currency. */
  protected readonly enPrice = LANDING_PRICE_EN;

  readonly label = input.required<string>();

  protected readonly jobs = [
    {
      name: 'Decabill 5.7.0',
      meta: 'Updated for you overnight',
      state: 'Current',
      color: 'success' as const,
      progress: null,
    },
    {
      name: 'Monthly billing run',
      meta: '161 of 214 subscriptions invoiced',
      state: 'Running',
      color: 'primary' as const,
      progress: 75,
    },
    {
      name: 'E-invoices',
      meta: 'ZUGFeRD and XRechnung attached to every invoice',
      state: 'Active',
      color: 'success' as const,
      progress: null,
    },
    {
      name: 'Payment reconciliation',
      meta: 'Last bank import 12 minutes ago',
      state: 'Synced',
      color: 'success' as const,
      progress: null,
    },
  ];
}
