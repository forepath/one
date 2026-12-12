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
} from '@forepath/shared/frontend/ui-components';

/** Desktop hero scene: the billing console in the desktop window, an invoice list and the selected invoice. */
@Component({
  selector: 'framework-portal-desktop-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    LandingPricePipe,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './desktop-illustration.component.html',
  styleUrl: './desktop-illustration.component.scss',
})
export class DesktopIllustrationComponent {
  /** English mock screen: `€1,240.00` on every page language, converted into the visitor's currency. */
  protected readonly enPrice = LANDING_PRICE_EN;

  readonly label = input.required<string>();

  protected readonly invoices = [
    {
      number: 'INV-2026-0142',
      customer: 'Northwind Studio GmbH',
      state: 'Open',
      color: 'primary' as const,
      active: true,
    },
    { number: 'INV-2026-0141', customer: 'Blue Harbor Media', state: 'Paid', color: 'success' as const, active: false },
    { number: 'INV-2026-0139', customer: 'Acme Hosting', state: 'Paid', color: 'success' as const, active: false },
    { number: 'INV-2026-0118', customer: 'Lindqvist & Co.', state: 'Overdue', color: 'danger' as const, active: false },
  ];

  protected readonly lines = [
    { title: 'Managed hosting M, October', amount: 480 },
    { title: 'Website care, 6 hours', amount: 562.02 },
  ];
}
