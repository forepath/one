import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, LOCALE_ID, OnInit } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import {
  LANDING_PRICE_EN,
  LandingPricePipe,
  SharedContactPersonComponent,
  SharedHeroMascotComponent,
  SharedMarkStackComponent,
} from '@forepath/shared/frontend/feature-landingpage';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import { addPageMetaTags, buildPageMetaTags } from '@forepath/shared/frontend/util-meta';

@Component({
  selector: 'framework-forepath-pricing',
  imports: [
    SharedMarkStackComponent,
    SharedHeroMascotComponent,
    SharedContactPersonComponent,
    FpcButtonComponent,
    CommonModule,
    RouterModule,
    LandingPricePipe,
  ],
  styleUrls: ['./pricing.component.scss'],
  templateUrl: './pricing.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForepathPricingComponent implements OnInit {
  /** The rate tables are not translated: they keep `€1,160.62` on every page language. */
  protected readonly enPrice = LANDING_PRICE_EN;

  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const metaTitle = $localize`:@@featureForepathPricing-metaTitle:Service pricing :: ForePath`;
    const metaDescription = $localize`:@@featureForepathPricing-metaDescription:Transparent ForePath rates for IT systems and software development. Clear billing units, emergency tariffs, and travel costs for predictable IT investment.`;

    this.titleService.setTitle(metaTitle);
    this.destroyRef.onDestroy(
      addPageMetaTags(
        this.metaService,
        buildPageMetaTags({
          description: metaDescription,
          keywords: $localize`:@@featureForepathPricing-metaKeywords:ForePath pricing, IT systems rates, software development pricing, managed IT, consulting rates Germany`,
          author: 'IPvX UG (haftungsbeschränkt)',
          robots: 'index, follow',
          canonicalUrl: 'https://forepath.io/pricing',
          socialTitle: metaTitle,
          socialDescription: metaDescription,
          socialImageUrl: this.environment.socialPreview.urls.image,
          localeId: this.locale,
          localizeCanonicalUrl: this.environment.application.production,
        }),
      ),
    );
  }
}
