import { Route } from '@angular/router';
import {
  loadServicePlans$,
  loadServicePlansBatch$,
  ServicePlansFacade,
  servicePlansReducer,
} from '@forepath/decabill/frontend/data-access-portal';
import {
  createBrandContactDetails,
  createSharedContactRoute,
  createSharedNotFoundRoute,
} from '@forepath/shared/frontend/feature-landingpage';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { SpirdeAppsComponent } from './apps/apps.component';
import { SpirdeCloudComponent } from './cloud/cloud.component';
import { SpirdeCompareComponent } from './compare/compare.component';
import { SpirdeContainerComponent } from './container/container.component';
import { SpirdeDataCentersComponent } from './data-centers/data-centers.component';
import { SpirdeDomainsComponent } from './domains/domains.component';
import { SpirdeFeaturesComponent } from './features/features.component';
import { SpirdeHomeComponent } from './home/home.component';
import { SpirdeHowItWorksComponent } from './how-it-works/how-it-works.component';
import { SpirdeLegalDisclosureComponent } from './legal/disclosure/disclosure.component';
import { SpirdeLegalPrivacyComponent } from './legal/privacy/privacy.component';
import { SpirdeLegalTermsComponent } from './legal/terms/terms.component';
import { SpirdeLocationsComponent } from './locations/locations.component';
import { SpirdeMspComponent } from './msp/msp.component';
import { SpirdePricingComponent } from './pricing/pricing.component';
import { SpirdeProvidersComponent } from './providers/providers.component';
import { SpirdeResellersComponent } from './resellers/resellers.component';

export const portalRoutes: Route[] = [
  {
    path: '',
    component: SpirdeContainerComponent,
    providers: [
      ServicePlansFacade,
      provideState('servicePlans', servicePlansReducer),
      provideEffects({ loadServicePlans$, loadServicePlansBatch$ }),
    ],
    children: [
      { path: '', component: SpirdeHomeComponent },
      { path: 'cloud', component: SpirdeCloudComponent },
      { path: 'features', component: SpirdeFeaturesComponent },
      { path: 'apps', component: SpirdeAppsComponent },
      { path: 'domains', component: SpirdeDomainsComponent },
      { path: 'locations', component: SpirdeLocationsComponent },
      { path: 'providers', component: SpirdeProvidersComponent },
      { path: 'data-centers', component: SpirdeDataCentersComponent },
      { path: 'pricing', component: SpirdePricingComponent },
      { path: 'what-is-an-msp', component: SpirdeMspComponent },
      // One route each: prerendering and the sitemap only know literal paths.
      { path: 'compare/in-house', component: SpirdeCompareComponent, data: { slug: 'in-house' } },
      { path: 'compare/traditional-msp', component: SpirdeCompareComponent, data: { slug: 'traditional-msp' } },
      { path: 'compare/unmanaged-servers', component: SpirdeCompareComponent, data: { slug: 'unmanaged-servers' } },
      { path: 'compare/hyperscaler', component: SpirdeCompareComponent, data: { slug: 'hyperscaler' } },
      { path: 'resellers', component: SpirdeResellersComponent },
      { path: 'how-it-works', component: SpirdeHowItWorksComponent },
      { path: 'legal/disclosure', component: SpirdeLegalDisclosureComponent },
      { path: 'legal/privacy', component: SpirdeLegalPrivacyComponent },
      { path: 'legal/terms', component: SpirdeLegalTermsComponent },
      createSharedContactRoute({
        heroTheme: 'dark',
        contactPerson: 'spirde',
        contactPersonSignature: 'start',
        contactDetails: createBrandContactDetails({ email: 'hi@spirde.com', websiteUrl: 'https://spirde.com' }),
      }),
      // Unknown URLs: the not-found page with status 404 (not the home page with 200).
      createSharedNotFoundRoute({ brand: 'spirde' }),
    ],
  },
];
