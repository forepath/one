import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  RESPONSE_INIT,
  inject,
} from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import { addPageMetaTags, buildPageMetaTags } from '@forepath/shared/frontend/util-meta';

import { SharedHeroMascotComponent } from '../../hero-mascot/hero-mascot.component';
import { SharedMarkStackComponent } from '../../mark-stack/mark-stack.component';
import { SHARED_NOT_FOUND_PAGE_DATA_KEY, type SharedNotFoundPageConfig } from '../not-found-page.config';

/** HTTP status of the not-found page during server rendering. */
export const SHARED_NOT_FOUND_STATUS = 404;

@Component({
  selector: 'shared-not-found-page',
  imports: [SharedMarkStackComponent, SharedHeroMascotComponent, RouterLink, FpcButtonComponent],
  templateUrl: './not-found-page.component.html',
  styleUrl: './not-found-page.component.scss',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedNotFoundPageComponent implements OnInit {
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pageConfig = inject(ActivatedRoute).snapshot.data[
    SHARED_NOT_FOUND_PAGE_DATA_KEY
  ] as SharedNotFoundPageConfig;

  readonly brand = this.pageConfig.brand;

  constructor() {
    // Server rendering only (`null` in the browser and during prerendering): the server sends this status.
    const responseInit = inject(RESPONSE_INIT, { optional: true });

    if (responseInit) {
      responseInit.status = SHARED_NOT_FOUND_STATUS;
    }
  }

  ngOnInit(): void {
    const productName = this.environment.application.productName;
    const metaTitle = $localize`:@@sharedFeatureLandingpageNotFound-metaTitle:Page not found :: ${productName}:productName:`;
    const metaDescription = $localize`:@@sharedFeatureLandingpageNotFound-metaDescription:The page you are looking for does not exist or has moved.`;

    this.titleService.setTitle(metaTitle);
    this.destroyRef.onDestroy(
      addPageMetaTags(
        this.metaService,
        buildPageMetaTags({
          description: metaDescription,
          author: 'IPvX UG (haftungsbeschränkt)',
          // Not indexed, but its links are followed.
          robots: 'noindex, follow',
          socialTitle: metaTitle,
          socialDescription: metaDescription,
          socialImageUrl: this.environment.socialPreview.urls.image,
          localeId: this.locale,
        }),
      ),
    );
  }
}
