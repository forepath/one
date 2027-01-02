import {
  AddonsFacade,
  MetersFacade,
  ServicePlansFacade,
  ServiceTypesFacade,
  addonsReducer,
  createAddon$,
  createMeter$,
  createServicePlan$,
  createServiceType$,
  deleteAddon$,
  deleteMeter$,
  deleteServicePlan$,
  deleteServiceType$,
  loadAddon$,
  loadAddons$,
  loadAddonsBatch$,
  loadMeter$,
  loadMeters$,
  loadMetersBatch$,
  loadProviderDetails$,
  loadServicePlan$,
  loadServicePlans$,
  loadServicePlansBatch$,
  loadServiceType$,
  loadServiceTypes$,
  loadServiceTypesBatch$,
  metersReducer,
  servicePlansReducer,
  serviceTypesReducer,
  updateAddon$,
  updateMeter$,
  updateServicePlan$,
  updateServiceType$,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { billingAdminGuard } from '../guards/billing-admin.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `catalog` adds to the console: service providers, plans, add-ons and meters. */
export function createCatalogParts(): ConsoleParts {
  return {
    adminPages: [
      {
        path: 'service-types',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () =>
          import('../service-types-page/service-types-page.component').then((m) => m.ServiceTypesPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-serviceTypesPage:Service providers`),
      },
      {
        path: 'addons',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () => import('../addons-page/addons-page.component').then((m) => m.AddonsPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-addonsPage:Add-ons`),
      },
      {
        path: 'meters',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () => import('../meters-page/meters-page.component').then((m) => m.MetersPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-metersPage:Usage meters`),
      },
      {
        path: 'service-plans',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () =>
          import('../service-plans-page/service-plans-page.component').then((m) => m.ServicePlansPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-servicePlansPage:Service plans`),
      },
    ],
    providers: [
      ServicePlansFacade,
      provideState('servicePlans', servicePlansReducer),
      ServiceTypesFacade,
      provideState('serviceTypes', serviceTypesReducer),
      AddonsFacade,
      provideState('addons', addonsReducer),
      MetersFacade,
      provideState('meters', metersReducer),
    ],
    effects: {
      loadProviderDetails$,
      loadServiceTypes$,
      loadServiceTypesBatch$,
      loadServiceType$,
      createServiceType$,
      updateServiceType$,
      deleteServiceType$,
      loadAddons$,
      loadAddonsBatch$,
      loadAddon$,
      createAddon$,
      updateAddon$,
      deleteAddon$,
      loadMeters$,
      loadMetersBatch$,
      loadMeter$,
      createMeter$,
      updateMeter$,
      deleteMeter$,
      loadServicePlans$,
      loadServicePlansBatch$,
      loadServicePlan$,
      createServicePlan$,
      updateServicePlan$,
      deleteServicePlan$,
    },
  };
}
