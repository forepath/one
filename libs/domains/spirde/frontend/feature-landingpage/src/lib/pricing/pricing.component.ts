import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID } from '@angular/core';
import { RouterModule } from '@angular/router';
import {
  DEFAULT_PUBLIC_OFFERING_CURRENCY,
  formatPublicOfferingAmount,
  formatPublicOfferingPrice,
  type PublicServicePlanOffering,
} from '@forepath/decabill/frontend/data-access-portal';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeAutomationIllustrationComponent } from '../illustrations/automation-illustration/automation-illustration.component';
import { billingIntervalSuffix } from '../shared/billing-interval';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { highlightIconClass } from '../shared/highlight-icon';
import { SpirdeModuleGridComponent, type SpirdeModule } from '../shared/module-grid/module-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';
import { injectPlans } from '../shared/plans';
import { recommendedPlanId, withRecommendedInMiddle } from '../shared/recommended-plan';
import { SpirdeShowcaseComponent } from '../shared/showcase/showcase.component';

@Component({
  selector: 'framework-spirde-pricing',
  standalone: true,
  imports: [
    FpcButtonComponent,
    RouterModule,
    SpirdeAutomationIllustrationComponent,
    SpirdeCtaComponent,
    SpirdeModuleGridComponent,
    SpirdePageHeroComponent,
    SpirdeShowcaseComponent,
  ],
  templateUrl: './pricing.component.html',
  styleUrl: './pricing.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdePricingComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly plans = injectPlans();
  readonly offers = computed(() => withRecommendedInMiddle(this.plans.plans()));
  readonly recommendedId = computed(() => recommendedPlanId(this.plans.plans()));
  readonly billingIntervalSuffix = billingIntervalSuffix;
  readonly iconClass = highlightIconClass;

  readonly principles: readonly SpirdeModule[] = [
    {
      icon: 'cloud',
      visual: 'one-bill',
      title: $localize`:@@featureSpirde-pricing-ours:Our cloud: one price`,
      text: $localize`:@@featureSpirde-pricing-ours-text:Server and management together. No separate provider bill.`,
    },
    {
      icon: 'person-lock',
      visual: 'two-bills',
      title: $localize`:@@featureSpirde-pricing-yours:Your cloud: management only`,
      text: $localize`:@@featureSpirde-pricing-yours-text:You pay the server to your provider and the plan price to us. The builder shows both cases where a plan offers them.`,
    },
    {
      icon: 'calendar-day',
      visual: 'days',
      title: $localize`:@@featureSpirde-pricing-day:Billed by the day`,
      text: $localize`:@@featureSpirde-pricing-day-text:If you start in the middle of a month, you pay for the remaining days, not the whole month.`,
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-pricing-meta-title:Managed hosting prices`,
      description: $localize`:@@featureSpirde-pricing-meta-description:What managed hosting costs at Spirde: live plan prices including VAT, billed by the day, in our cloud or in your own.`,
      keywords: $localize`:@@featureSpirde-pricing-meta-keywords:managed hosting price, managed server cost, affordable managed service provider`,
    });
  }

  price(plan: PublicServicePlanOffering): string | null {
    const { amount, currency, prefix } = formatPublicOfferingPrice(plan);

    if (amount === null) {
      return null;
    }

    const price = formatPublicOfferingAmount(amount, currency, this.locale);

    return prefix ? $localize`:@@featureSpirde-builder-from:from ${price}:PRICE:` : price;
  }

  /** Setup fee and first price, always next to the later price above. */
  startPriceNote(plan: PublicServicePlanOffering): string | null {
    if (plan.priceUnavailable) {
      return null;
    }

    const currency = plan.currency || DEFAULT_PUBLIC_OFFERING_CURRENCY;
    const money = (amount: number) => formatPublicOfferingAmount(amount, currency, this.locale);
    const notes = [
      plan.firstPriceGross === undefined
        ? null
        : $localize`:@@featureSpirde-pricing-first-price:First period ${money(plan.firstPriceGross)}:PRICE:`,
      plan.setupGross
        ? $localize`:@@featureSpirde-pricing-setup-fee:plus ${money(plan.setupGross)}:PRICE: setup fee, once`
        : null,
    ].filter(Boolean);

    return notes.join(', ') || null;
  }
}
