import type { CatalogPrice } from './catalog-prices.types';

/**
 * Shipping zones (`/admin/billing/shipping-zones`): countries with their weight brackets. Without any active zone
 * shipping is not charged; once zones exist, a country without a zone cannot receive goods. The smallest bracket whose
 * maximum weight covers the order weight applies; from `freeFromNet` (net goods value, zone currency) shipping is
 * free.
 */

/** One weight bracket of a zone; prices in the zone currency, other currencies explicit or derived at the ECB rate. */
export interface ShippingRate {
  id: string;
  /** Up to this total weight (kg); null: any weight (the last bracket). */
  maxWeightKg: number | null;
  priceNet: number;
  /** Explicit prices in other currencies (EUR included when the zone currency is not EUR). */
  prices: CatalogPrice[];
}

export interface ShippingZone {
  id: string;
  name: string;
  /** ISO 3166-1 alpha-2 codes; each country belongs to at most one zone. */
  countries: string[];
  /** ISO 4217 base currency of the rates and the free-shipping threshold. */
  currency: string;
  /** Net goods value from which shipping is free (zone currency); null: never free. */
  freeFromNet: number | null;
  /** Fixed thresholds in other currencies. */
  freeFromPrices?: CatalogPrice[];
  isActive: boolean;
  position: number;
  rates: ShippingRate[];
  createdAt: string;
  updatedAt: string;
}

/** One weight bracket of a save payload (`id` keeps an existing rate and its currency prices). */
export interface ShippingRateInput {
  id?: string;
  maxWeightKg?: number | null;
  priceNet: number;
  /** Sent: replaces the explicit prices of the rate; omitted: keeps them. */
  prices?: CatalogPrice[];
}

/** Create or replace a shipping zone with its rates (PUT sends the whole zone). */
export interface ShippingZoneInput {
  name: string;
  countries: string[];
  currency: string;
  freeFromNet?: number | null;
  /** Sent: replaces the fixed thresholds in other currencies; omitted: kept. */
  freeFromPrices?: CatalogPrice[];
  isActive?: boolean;
  position?: number;
  rates: ShippingRateInput[];
}

/** Shipping before ordering: `no_address` without a delivery address, else the quote of an article (with the cart's goods) or a plan. */
export interface ShippingPreview {
  status: 'not_configured' | 'free' | 'charged' | 'unavailable' | 'no_address';
  net: number;
  currency: string;
  country: string | null;
  zoneName: string | null;
  /** Free from this net goods value (customer currency); null: never free. */
  freeFromNet: number | null;
  /** Cheapest rate of the zone. */
  fromNet: number | null;
  /** What the goods still lack for free shipping. */
  missingForFreeNet: number | null;
  /** The article quote includes the goods already in the cart (one goods order). */
  includesCart: boolean;
  reason?: 'country' | 'weight' | 'currency';
  message?: string;
}

export interface ShippingPreviewParams {
  articleId?: string;
  quantity?: number;
  planId?: string;
}
