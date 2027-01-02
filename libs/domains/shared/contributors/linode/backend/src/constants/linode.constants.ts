import type { CloudCredential, CloudServerStatus } from '@forepath/shared/backend/util-cloud-providers';

export const LINODE_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'LINODE_API_TOKEN', name: 'apiToken', label: 'API token', secret: true },
];

/** Names of the regions by id. */
export const LINODE_LOCATIONS: Readonly<Record<string, string>> = {
  'ap-northeast': 'Tokyo 2, JP',
  'ap-south': 'Singapore, SG',
  'ap-southeast': 'Sydney, AU',
  'ap-west': 'Mumbai, IN',
  'au-mel': 'Melbourne, AU',
  'br-gru': 'Sao Paulo, BR',
  'ca-central': 'Toronto, CA',
  'de-fra-2': 'Frankfurt 2, DE',
  'es-mad': 'Madrid, ES',
  'eu-central': 'Frankfurt, DE',
  'eu-west': 'London, UK',
  'fr-par': 'Paris, FR',
  'fr-par-2': 'Paris 2, FR',
  'gb-lon': 'London 2, UK',
  'id-cgk': 'Jakarta, ID',
  'in-bom-2': 'Mumbai 2, IN',
  'in-maa': 'Chennai, IN',
  'it-mil': 'Milan, IT',
  'jp-osa': 'Osaka, JP',
  'jp-tyo-3': 'Tokyo 3, JP',
  'nl-ams': 'Amsterdam, NL',
  'se-sto': 'Stockholm, SE',
  'sg-sin-2': 'Singapore 2, SG',
  'us-central': 'Dallas, TX',
  'us-east': 'Newark, NJ',
  'us-iad': 'Washington, DC',
  'us-iad-2': 'Washington 2, DC',
  'us-lax': 'Los Angeles, CA',
  'us-mia': 'Miami, FL',
  'us-ord': 'Chicago, IL',
  'us-sea': 'Seattle, WA',
  'us-southeast': 'Atlanta, GA',
  'us-west': 'Fremont, CA',
};

export const LINODE_ID = /^\d{1,20}$/;
export const REGION_ID = /^[a-z]{2}(?:-[a-z0-9]+){1,3}$/;
export const TYPE_ID = /^g\d[a-z0-9-]{1,60}$/;
export const IMAGE_SLUG = /^(?:ubuntu|debian|almalinux|rocky|centos-stream)\d{1,2}(?:\.\d{2})?$/;
export const MAX_ENCODED_USER_DATA_BYTES = 65_535;
export const MAX_PAGES = 20;
export const POWER_TIMEOUT_MS = 5 * 60_000;
export const RESIZE_TIMEOUT_MS = 60 * 60_000;
export const EXCLUDED_CLASSES = new Set(['gpu', 'accelerated']);
export const DISTRIBUTIONS: ReadonlyArray<[prefix: string, distribution: string]> = [
  ['ubuntu', 'ubuntu'],
  ['debian', 'debian'],
  ['almalinux', 'alma'],
  ['rocky', 'rocky'],
  ['centos-stream', 'centos-stream'],
];
export const STATUSES: Readonly<Record<string, CloudServerStatus>> = {
  running: 'running',
  offline: 'off',
  booting: 'starting',
  busy: 'migrating',
  rebooting: 'starting',
  shutting_down: 'stopping',
  provisioning: 'initializing',
  deleting: 'deleting',
  migrating: 'migrating',
  rebuilding: 'initializing',
  cloning: 'migrating',
  restoring: 'migrating',
  stopped: 'off',
  resizing: 'migrating',
};
