import { DestroyRef, inject, LOCALE_ID } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';
import { addPageMetaTags, buildPageMetaTags, formatProductMetaTitle } from '@forepath/shared/frontend/util-meta';

export interface SpirdePageMeta {
  title: string;
  description: string;
  keywords: string;
}

/** Title and meta tags of a page for as long as the component lives. Call it in the constructor. */
export function useSpirdePageMeta(meta: SpirdePageMeta): void {
  const environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  const metaService = inject(Meta);
  const title = formatProductMetaTitle(meta.title, environment.application.productName);

  inject(Title).setTitle(title);
  inject(DestroyRef).onDestroy(
    addPageMetaTags(
      metaService,
      buildPageMetaTags({
        description: meta.description,
        keywords: meta.keywords,
        author: 'IPvX UG (haftungsbeschränkt)',
        robots: 'index, follow',
        socialTitle: title,
        socialDescription: meta.description,
        socialImageUrl: environment.socialPreview.urls.image,
        localeId: inject(LOCALE_ID),
        siteName: environment.application.productName,
      }),
    ),
  );
}
