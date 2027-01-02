import {
  AdminPromotionsFacade,
  PromotionsFacade,
  adminPromotionsReducer,
  createAdminPromotion$,
  deactivateAdminPromotion$,
  loadActivePromotions$,
  loadAdminPromotionRedemptions$,
  loadAdminPromotions$,
  loadPromotionRedemptions$,
  promotionsReducer,
  redeemPromotion$,
  updateAdminPromotion$,
  validatePromotion$,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { authGuard } from '@forepath/identity/frontend';
import { provideState } from '@ngrx/store';

import { billingAdminGuard } from '../guards/billing-admin.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `promotions` adds to the console: promotions. */
export function createPromotionsParts(): ConsoleParts {
  return {
    pages: [
      {
        path: 'promotions',
        canActivate: [authGuard],
        loadComponent: () =>
          import('../promotions-page/promotions-page.component').then((m) => m.PromotionsPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-promotionsPage:Promotions`),
      },
    ],
    adminPages: [
      {
        path: 'promotions',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () =>
          import('../admin-promotions-page/admin-promotions-page.component').then(
            (m) => m.AdminPromotionsPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-adminPromotionsPage:Promotions`),
      },
    ],
    providers: [
      PromotionsFacade,
      provideState('promotions', promotionsReducer),
      AdminPromotionsFacade,
      provideState('adminPromotions', adminPromotionsReducer),
    ],
    effects: {
      loadAdminPromotions$,
      createAdminPromotion$,
      updateAdminPromotion$,
      deactivateAdminPromotion$,
      loadAdminPromotionRedemptions$,
      loadActivePromotions$,
      loadPromotionRedemptions$,
      validatePromotion$,
      redeemPromotion$,
    },
  };
}
