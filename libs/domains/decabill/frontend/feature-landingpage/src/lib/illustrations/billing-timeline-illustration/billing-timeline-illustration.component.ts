import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  LANDING_PRICE_EN,
  LandingPricePipe,
  SharedAppIllustrationComponent,
} from '@forepath/shared/frontend/feature-landingpage';
import { FpcBadgeComponent, FpcLaneHeaderComponent } from '@forepath/shared/frontend/ui-components';

interface TimelineEvent {
  title: string;
  meta: string;
  /** EUR amount shown before `meta` (converted into the visitor's currency). */
  amount?: number;
  time: string;
  /** Integration logo, or a Bootstrap icon when Decabill does the step itself. */
  logo?: string;
  icon?: string;
}

/** "How it works" scene: one subscription's activity from sign-in to the DATEV export. */
@Component({
  selector: 'framework-portal-billing-timeline-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent, LandingPricePipe, FpcBadgeComponent, FpcLaneHeaderComponent],
  templateUrl: './billing-timeline-illustration.component.html',
  styleUrl: './billing-timeline-illustration.component.scss',
})
export class BillingTimelineIllustrationComponent {
  /** English mock screen: `€1,240.00` on every page language, converted into the visitor's currency. */
  protected readonly enPrice = LANDING_PRICE_EN;

  readonly label = input.required<string>();

  protected readonly events: TimelineEvent[] = [
    {
      title: 'Customer signed in',
      meta: 'Single sign-on with OpenID Connect',
      time: '09:12',
      logo: 'assets/images/logos/oidc.svg',
    },
    {
      title: 'Subscribed to Managed hosting M',
      meta: 'Ordered from the pricing page',
      time: '09:14',
      icon: 'bi-cart-check',
    },
    {
      title: 'Payment received',
      amount: 58.31,
      meta: 'by card through Stripe',
      time: '09:14',
      logo: 'assets/images/logos/stripe.svg',
    },
    {
      title: 'Server provisioned',
      meta: 'CX32 in Falkenstein, ready in 48 seconds',
      time: '09:15',
      logo: 'assets/images/logos/hetzner.svg',
    },
    {
      title: 'Invoice INV-2026-0142 issued',
      meta: 'E-invoice with ZUGFeRD data',
      time: '09:15',
      icon: 'bi-file-earmark-check',
    },
    { title: 'Exported to DATEV', meta: 'October booking batch', time: '1 Nov', logo: 'assets/images/logos/datev.svg' },
  ];
}
