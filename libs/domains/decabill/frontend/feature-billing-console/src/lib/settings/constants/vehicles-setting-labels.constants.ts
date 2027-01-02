import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const VEHICLES_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_VEHICLE_TRIP_EDIT_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_TRIP_EDIT_DAYS:Logbook: edit window (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_TRIP_EDIT_DAYS:Days after recording during which a trip may still be edited; afterwards it is locked (corrections only as a documented revision).`,
  },
  BILLING_VEHICLE_POSITION_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_POSITION_RETENTION_DAYS:GPS positions: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_POSITION_RETENTION_DAYS:Telematics positions that belong to no trip are deleted after this many days (data minimisation). 0 keeps them.`,
  },
  BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS:Driving licence check: interval (months)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS:Default interval until the next driving licence check of a driver.`,
  },
  BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT:Fuel expense account`,
    description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT:Expense account for fuel and charging entries of vehicles without an account of their own. Empty uses the vehicle costs account of the chart of accounts.`,
  },
  BILLING_VEHICLE_ATTACHMENT_MAX_BYTES: {
    title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_ATTACHMENT_MAX_BYTES:Vehicle attachments: maximum size`,
    description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_ATTACHMENT_MAX_BYTES:Largest file in bytes for vehicle documents, receipts and accident photos.`,
  },
  BILLING_GEOCODING_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_ENABLED:Address search (geocoding)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_ENABLED:Look up addresses of trips through a Nominatim server (OpenStreetMap). Off: coordinates are picked on the map.`,
  },
  BILLING_GEOCODING_URL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_URL:Geocoding server URL`,
    description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_URL:Base URL of a Nominatim server (HTTPS). Empty uses the public OpenStreetMap server.`,
  },
  BILLING_GEOCODING_USER_AGENT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_USER_AGENT:Geocoding user agent`,
    description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_USER_AGENT:Identifying user agent sent to the geocoding server (required by the usage policy of the public server).`,
  },
  BILLING_GEOCODING_EMAIL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_EMAIL:Geocoding contact email`,
    description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_EMAIL:Contact address sent to the geocoding server for heavy use.`,
  },
  BILLING_MAP_TILE_URL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_MAP_TILE_URL:Map tile URL`,
    description: $localize`:@@featureBillingSettings-description-BILLING_MAP_TILE_URL:HTTPS template of the map tiles with the zoom, x and y placeholders of the tile provider. Empty uses OpenStreetMap.`,
  },
  BILLING_MAP_ATTRIBUTION: {
    title: $localize`:@@featureBillingSettings-title-BILLING_MAP_ATTRIBUTION:Map attribution`,
    description: $localize`:@@featureBillingSettings-description-BILLING_MAP_ATTRIBUTION:Copyright notice shown on the maps (required by the tile provider).`,
  },
  BILLING_VEHICLE_REMINDERS_CRON: {
    title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_REMINDERS_CRON:Fleet reminders: schedule`,
    description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_REMINDERS_CRON:Cron schedule of the daily check for due maintenance, licence checks and incomplete trips.`,
  },
};
