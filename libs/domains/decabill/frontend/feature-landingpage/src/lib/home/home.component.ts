import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  LOCALE_ID,
  OnInit,
  PLATFORM_ID,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import type { PublicServicePlanOffering } from '@forepath/decabill/frontend/data-access-portal';
import {
  formatPublicOfferingAmount,
  formatPublicOfferingPrice,
  ServicePlansFacade,
  type PublicOfferingPriceDisplay,
} from '@forepath/decabill/frontend/data-access-portal';
import {
  LandingCurrencyService,
  SharedContactPersonComponent,
  SharedHeroMascotComponent,
  SharedMarkStackComponent,
} from '@forepath/shared/frontend/feature-landingpage';
import { FpcBadgeComponent, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import {
  addPageMetaTags,
  buildPageMetaTags,
  formatProductMetaTitle,
  LocalizedSiteUrlPipe,
} from '@forepath/shared/frontend/util-meta';

import { BillingTimelineIllustrationComponent } from '../illustrations/billing-timeline-illustration/billing-timeline-illustration.component';
import { OverviewIllustrationComponent } from '../illustrations/overview-illustration/overview-illustration.component';
import { PlanConfigIllustrationComponent } from '../illustrations/plan-config-illustration/plan-config-illustration.component';

@Component({
  selector: 'framework-portal-home',
  imports: [
    LocalizedSiteUrlPipe,
    SharedContactPersonComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    CommonModule,
    RouterModule,
    OverviewIllustrationComponent,
    PlanConfigIllustrationComponent,
    BillingTimelineIllustrationComponent,
    SharedHeroMascotComponent,
    SharedMarkStackComponent,
  ],
  styleUrl: './home.component.scss',
  templateUrl: './home.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalHomeComponent implements OnInit {
  /** Hero feature badges, in the two rows of the badge band. */
  protected readonly heroBadgeRows: readonly (readonly string[])[] = [
    [
      $localize`:@@featureDecabillHome-heroBadge1:Offers & projects`,
      $localize`:@@featureDecabillHome-heroBadge2:SaaS subscriptions`,
      $localize`:@@featureDecabillHome-heroBadge3:Automatic provisioning`,
      $localize`:@@featureDecabillHome-heroBadge7:Inventory`,
    ],
    [
      $localize`:@@featureDecabillHome-heroBadge4:ZUGFeRD & XRechnung`,
      $localize`:@@featureDecabillHome-heroBadge8:Double-entry accounting`,
      $localize`:@@featureDecabillHome-heroBadge5:Stripe payments`,
      $localize`:@@featureDecabillHome-heroBadge6:Multi-tenant`,
    ],
  ];
  /** Each band row repeats its badges four times: two identical halves, each wider than the band. */
  protected readonly heroBadgeCopies = [0, 1, 2, 3] as const;

  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly servicePlansFacade = inject(ServicePlansFacade);
  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly landingCurrency = inject(LandingCurrencyService);

  readonly cheapestOffering = toSignal(this.servicePlansFacade.getCheapestServicePlanOffering$(), {
    initialValue: null,
  });

  readonly cheapestOfferingLoading = toSignal(this.servicePlansFacade.getCheapestServicePlanOfferingLoading$(), {
    initialValue: false,
  });

  readonly cheapestLoaded = toSignal(this.servicePlansFacade.getCheapestServicePlanOfferingLoaded$(), {
    initialValue: false,
  });

  readonly billingBaseUrl = this.environment.application.production
    ? `${this.environment.landing.urls.portal}/${this.locale}/orders/subscriptions?order=true`
    : `${this.environment.landing.urls.portal}/orders/subscriptions?order=true`;

  constructor() {
    // Prices in the visitor's currency (none chosen: the tenant default); reloaded when the choice changes.
    effect(() => {
      const currency = this.landingCurrency.selected();

      if (isPlatformBrowser(this.platformId)) {
        this.servicePlansFacade.loadCheapestServicePlanOffering(undefined, currency ?? undefined);
      }
    });
  }

  ngOnInit(): void {
    const pageTitle = $localize`:@@featureDecabillHome-metaTitlePage:Billing for agencies and digital products`;
    const metaTitle = formatProductMetaTitle(pageTitle, this.environment.application.productName);
    const metaDescription = $localize`:@@featureDecabillHome-metaDescription:Decabill helps agencies and digital product teams bill services, projects, SaaS subscriptions, and hosting. Offers, e-invoicing, payments, dunning, accounting, and customer self-service in one multi-tenant platform.`;

    this.titleService.setTitle(metaTitle);
    this.destroyRef.onDestroy(
      addPageMetaTags(
        this.metaService,
        buildPageMetaTags({
          description: metaDescription,
          keywords: $localize`:@@featureDecabillHome-metaKeywords:Decabill, agency billing, digital products, SaaS billing, hosting billing, multi-tenant, NestJS, invoicing, Stripe, ZUGFeRD, XRechnung, dunning, accounting, DATEV`,
          author: 'IPvX UG (haftungsbeschränkt)',
          robots: 'index, follow',
          socialTitle: metaTitle,
          socialDescription: metaDescription,
          socialImageUrl: this.environment.socialPreview.urls.image,
          localeId: this.locale,
          siteName: this.environment.application.productName,
        }),
      ),
    );
  }

  billingIntervalSuffix(plan: PublicServicePlanOffering): string {
    const value = plan.billingIntervalValue;
    const type = plan.billingIntervalType;

    if (type === 'month' && value === 1) {
      return $localize`:@@featureDecabillHome-planPriceMonth:/ month`;
    }

    if (type === 'year' && value === 1) {
      return $localize`:@@featureDecabillHome-planPriceYear:/ year`;
    }

    if (type === 'hour' && value === 1) {
      return $localize`:@@featureDecabillHome-planPriceHour:/ hour`;
    }

    if (type === 'day' && value === 1) {
      return $localize`:@@featureDecabillHome-planPriceDay:/ day`;
    }

    if (type === 'month') {
      return $localize`:@@featureDecabillHome-planPriceMonths:/ ${value}:intervalValue: months`;
    }

    if (type === 'hour') {
      return $localize`:@@featureDecabillHome-planPriceHours:/ ${value}:intervalValue: hours`;
    }

    if (type === 'day') {
      return $localize`:@@featureDecabillHome-planPriceDays:/ ${value}:intervalValue: days`;
    }

    if (type === 'year') {
      return $localize`:@@featureDecabillHome-planPriceYears:/ ${value}:intervalValue: years`;
    }

    return ` / ${value} ${type}`;
  }

  formatPublicOfferingPrice = formatPublicOfferingPrice;

  /** `€12.34` / `$12.34` / `CHF 12.34` in the page locale. */
  formatPriceAmount(price: PublicOfferingPriceDisplay): string {
    return formatPublicOfferingAmount(price.amount ?? 0, price.currency, this.locale);
  }
}
