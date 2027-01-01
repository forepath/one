import { inject, LOCALE_ID } from '@angular/core';
import { ENVIRONMENT, type EnvironmentWithLandingAndCommunication } from '@forepath/shared/frontend/util-configuration';

export interface SpirdeOrderSelection {
  planId: string;
  provider?: string | null;
  region?: string | null;
  serverType?: string | null;
  osImage?: string | null;
  addonIds?: readonly string[];
  /** Choices for the order fields of the add-ons: add-on id, field, value. */
  addonConfigs?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** Order page of the portal, with the selection of the builder preselected. */
export function buildOrderUrl(portalBaseUrl: string, selection?: SpirdeOrderSelection): string {
  const params = new URLSearchParams({ order: 'true' });

  if (selection) {
    params.set('plan', selection.planId);

    for (const key of ['provider', 'region', 'serverType', 'osImage'] as const) {
      const value = selection[key];

      if (value) {
        params.set(key, value);
      }
    }

    if (selection.addonIds?.length) {
      params.set('addons', selection.addonIds.join(','));
    }

    const configs = Object.entries(selection.addonConfigs ?? {}).flatMap(([addonId, fields]) =>
      Object.entries(fields).map(([field, value]) => `${addonId}.${field}.${value}`),
    );

    if (configs.length) {
      params.set('addonConfigs', configs.join(','));
    }
  }

  return `${portalBaseUrl}/orders/subscriptions?${params.toString()}`;
}

/** Plan catalog of the portal, filtered to one service type (`domain`: all domain plans). */
export function buildCatalogUrl(portalBaseUrl: string, serviceType: string): string {
  return `${portalBaseUrl}/orders/subscriptions?${new URLSearchParams({ order: 'true', serviceType }).toString()}`;
}

/** Base URL of the portal in the page language (only production builds are localized). Call it in an injection context. */
export function injectPortalBaseUrl(): string {
  const environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  const locale = inject(LOCALE_ID);

  return environment.application.production
    ? `${environment.landing.urls.portal}/${locale}`
    : environment.landing.urls.portal;
}
