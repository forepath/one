import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, LOCALE_ID, OnInit } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterModule } from '@angular/router';
import { SharedHeroMascotComponent, SharedMarkStackComponent } from '@forepath/shared/frontend/feature-landingpage';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import {
  addPageMetaTags,
  buildPageMetaTags,
  formatProductMetaTitle,
  LocalizedSiteUrlPipe,
} from '@forepath/shared/frontend/util-meta';

@Component({
  selector: 'framework-spirde-legal-disclosure',
  imports: [
    SharedMarkStackComponent,
    SharedHeroMascotComponent,
    CommonModule,
    RouterModule,
    FpcButtonComponent,
    LocalizedSiteUrlPipe,
  ],
  styleUrl: './disclosure.component.scss',
  templateUrl: './disclosure.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeLegalDisclosureComponent implements OnInit {
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const pageTitle = $localize`:@@featureSpirdeLegalDisclosure-metaTitlePage:Legal Disclosure`;
    const metaTitle = formatProductMetaTitle(pageTitle, this.environment.application.productName);
    const metaDescription = $localize`:@@featureSpirdeLegalDisclosure-metaDescription:Imprint and legal disclosure for Spirde by IPvX UG (haftungsbeschränkt). Company details, representation, and regulatory information for Germany.`;

    this.titleService.setTitle(metaTitle);
    this.destroyRef.onDestroy(
      addPageMetaTags(
        this.metaService,
        buildPageMetaTags({
          description: metaDescription,
          keywords: $localize`:@@featureSpirdeLegalDisclosure-metaKeywords:Spirde, legal disclosure, managed hosting`,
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
}
