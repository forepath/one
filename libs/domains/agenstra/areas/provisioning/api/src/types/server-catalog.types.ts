/** A cloud whose credentials are complete. */
export interface ServerProviderInfo {
  type: string;
  displayName: string;
}

export interface ServerType {
  id: string;
  name: string;
  cores: number;
  /** In GB. */
  memory: number;
  /** In GB. */
  disk: number;
  /** In `currency`. */
  priceMonthly?: number;
  /** In `currency`. */
  priceHourly?: number;
  /** ISO 4217, `EUR` if it is missing. */
  currency?: string;
  description?: string;
}

/** Location or region with its name for people. */
export interface ProviderLocation {
  id: string;
  name: string;
  city?: string;
  country?: string;
}
