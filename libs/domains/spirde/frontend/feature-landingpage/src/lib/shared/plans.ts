import { isPlatformBrowser } from '@angular/common';
import { effect, inject, PLATFORM_ID, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ServicePlansFacade, type PublicServicePlanOffering } from '@forepath/decabill/frontend/data-access-portal';
import { LandingCurrencyService } from '@forepath/shared/frontend/feature-landingpage';

export interface SpirdePlans {
  plans: Signal<PublicServicePlanOffering[]>;
  loaded: Signal<boolean>;
  failed: Signal<boolean>;
  reload: () => void;
}

/** Public plans in the visitor's currency, reloaded when it changes. Call it in an injection context. */
export function injectPlans(): SpirdePlans {
  const facade = inject(ServicePlansFacade);
  const landingCurrency = inject(LandingCurrencyService);
  const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  const error = toSignal(facade.getServicePlansError$(), { initialValue: null });
  const load = () => {
    const currency = landingCurrency.selected();

    // Prices are live: not part of the prerendered page.
    if (isBrowser) {
      facade.loadServicePlans(currency ? { currency } : undefined);
    }
  };

  effect(load);

  return {
    plans: toSignal(facade.getServicePlans$(), { initialValue: [] }),
    loaded: toSignal(facade.getServicePlansLoaded$(), { initialValue: false }),
    failed: () => !!error(),
    reload: load,
  } as SpirdePlans;
}
