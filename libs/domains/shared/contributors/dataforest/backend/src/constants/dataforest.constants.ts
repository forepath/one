import type { CloudCredential } from '@forepath/shared/backend/util-cloud-providers';

export const DATAFOREST_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'DATAFOREST_API_TOKEN', name: 'apiToken', label: 'API token', secret: true },
  { key: 'DATAFOREST_PROJECT_ID', name: 'projectId', label: 'Project ID', secret: false, maxLength: 64 },
];

/** Names of the regions by id. */
export const DATAFOREST_LOCATIONS: Readonly<Record<string, string>> = {
  fra01: 'Frankfurt 1',
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REGION_ID = /^[a-z][a-z0-9-]{1,31}$/;
export const MODEL_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
export const IMAGE_REF = /^images\/[a-z0-9][a-z0-9._-]{0,63}\/versions\/[a-z0-9][a-z0-9._-]{0,63}$/i;
export const SSH_PUBLIC_KEY =
  /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)) [A-Za-z0-9+/]+={0,3}(?: [^\r\n]*)?$/;
export const MAX_USER_DATA_BYTES = 32 * 1024;
export const MIN_NAME_LENGTH = 3;
export const MAX_NAME_LENGTH = 50;
export const MAX_PAGES = 20;
export const CREATE_ATTEMPTS = 4;
export const POWER_BUSY_TIMEOUT_MS = 30_000;
export const SHUTDOWN_TIMEOUT_MS = 45_000;
export const DELETE_TIMEOUT_MS = 5 * 60_000;
export const RESIZE_TIMEOUT_MS = 15 * 60_000;
export const CAPACITY_CODES: ReadonlySet<string> = new Set([
  'ERR_NO_CAPACITY',
  'ERR_NO_IPV4_CAPACITY',
  'ERR_QUOTA_EXCEEDED',
]);
/** Windows of the metrics API with their length in seconds, ascending. */
export const METRIC_MODES: ReadonlyArray<readonly [string, number]> = [
  ['1h', 3600],
  ['24h', 86_400],
  ['7d', 7 * 86_400],
  ['30d', 30 * 86_400],
  ['3m', 90 * 86_400],
  ['6m', 180 * 86_400],
];
/** Letters of the image slug or name, longest match first. */
export const DISTRIBUTIONS: ReadonlyArray<readonly [string, string]> = [
  ['centosstream', 'centos-stream'],
  ['almalinux', 'alma'],
  ['rockylinux', 'rocky'],
  ['ubuntu', 'ubuntu'],
  ['debian', 'debian'],
  ['centos', 'centos-stream'],
  ['alma', 'alma'],
  ['rocky', 'rocky'],
];
