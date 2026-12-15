/**
 * DTO for a provider server type (e.g. Hetzner) with specs and pricing.
 * Used by GET /service-types/providers/:providerId/server-types for dropdowns and base price.
 */
export class ServerTypeDto {
  /** Unique identifier (e.g. cax11, cpx11). */
  id!: string;
  /** Human-readable name. */
  name!: string;
  /** CPU cores. */
  cores!: number;
  /** RAM in GB. */
  memory!: number;
  /** Disk in GB. */
  disk!: number;
  /** Provider price per month in `currency` (always EUR once served by ProviderServerTypesService). */
  priceMonthly?: number;
  /** Provider price per hour in `currency` (always EUR once served by ProviderServerTypesService). */
  priceHourly?: number;
  /**
   * ISO 4217 currency of `priceMonthly` / `priceHourly`. Catalogs declare their own currency (missing = EUR);
   * ProviderServerTypesService converts other currencies into EUR at today's rate, so consumers always get EUR.
   */
  currency?: string;
  /** Original catalog currency when the prices were converted into EUR (e.g. USD for DigitalOcean). */
  providerCurrency?: string;
  /** Original monthly catalog price in `providerCurrency` (set when converted or unavailable). */
  providerPriceMonthly?: number;
  /** Original hourly catalog price in `providerCurrency` (set when converted or unavailable). */
  providerPriceHourly?: number;
  /**
   * True when the catalog price is in another currency than EUR and no exchange rate (at most 14 days old) is
   * available: `priceMonthly` / `priceHourly` are then left out instead of using the foreign amount as EUR.
   */
  priceUnavailable?: boolean;
  /** Optional description. */
  description?: string;
  /** CPU architecture (`x86` or `arm`) when the provider reports it; used to offer matching OS images. */
  architecture?: string;
  /**
   * Final net period price of a plan on this server type (provider price plus the plan's margins); set when the
   * request names a `planId`. Customers get this instead of the provider prices.
   */
  customerPrice?: number;
}
