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
  FpcPageHeaderComponent,
  FpcProgressComponent,
  FpcSummaryCardComponent,
} from '@forepath/shared/frontend/ui-components';

/** Hero scene: the customer overview with plans, running services and recent invoices. */
@Component({
  selector: 'framework-portal-overview-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    LandingPricePipe,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcPageHeaderComponent,
    FpcProgressComponent,
    FpcSummaryCardComponent,
  ],
  templateUrl: './overview-illustration.component.html',
  styleUrl: './overview-illustration.component.scss',
})
export class OverviewIllustrationComponent {
  /** English mock screen: `€1,240.00` on every page language, converted into the visitor's currency. */
  protected readonly enPrice = LANDING_PRICE_EN;

  readonly label = input.required<string>();

  protected readonly services = [
    {
      name: 'Managed hosting M',
      meta: 'Falkenstein, renews 1 Nov',
      state: 'Running',
      color: 'success' as const,
      progress: null,
    },
    {
      name: 'Website care',
      meta: 'Monthly retainer, 6 hours',
      state: 'Active',
      color: 'success' as const,
      progress: null,
    },
    {
      name: 'Cloud server CX32',
      meta: 'Provisioning, 2 of 3 steps',
      state: 'Provisioning',
      color: 'primary' as const,
      progress: 66,
    },
    {
      name: 'Shop relaunch',
      meta: 'Project, 3 milestones',
      state: 'In progress',
      color: 'info' as const,
      progress: null,
    },
  ];

  protected readonly invoices = [
    {
      number: 'INV-2026-0142',
      meta: 'Issued 1 Oct, due 15 Oct',
      amount: 1240,
      state: 'Open',
      color: 'primary' as const,
    },
    { number: 'INV-2026-0131', meta: 'Issued 1 Sep', amount: 980, state: 'Paid', color: 'success' as const },
    {
      number: 'INV-2026-0118',
      meta: 'Issued 15 Aug, due 29 Aug',
      amount: 320,
      state: 'Overdue',
      color: 'danger' as const,
    },
    { number: 'INV-2026-0104', meta: 'Issued 1 Aug', amount: 980, state: 'Paid', color: 'success' as const },
  ];
}
