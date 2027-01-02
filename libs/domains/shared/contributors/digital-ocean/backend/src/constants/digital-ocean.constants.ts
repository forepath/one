import type { CloudCredential, CloudServerStatus } from '@forepath/shared/backend/util-cloud-providers';

import type { DigitalOceanMetricKey } from '../types/digital-ocean.types';

export const DIGITAL_OCEAN_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'DIGITALOCEAN_API_TOKEN', name: 'apiToken', label: 'API token', secret: true },
];

export const DIGITAL_OCEAN_LOCATIONS: Readonly<Record<string, string>> = {
  ams3: 'Amsterdam 3',
  blr1: 'Bangalore 1',
  fra1: 'Frankfurt 1',
  lon1: 'London 1',
  nyc1: 'New York 1',
  nyc3: 'New York 3',
  sfo2: 'San Francisco 2',
  sfo3: 'San Francisco 3',
  sgp1: 'Singapore 1',
  syd1: 'Sydney 1',
  tor1: 'Toronto 1',
};

export const DIGITAL_OCEAN_FALLBACK_IMAGES: readonly string[] = ['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04'];

export const DIGITAL_OCEAN_MAX_USER_DATA_BYTES = 64 * 1024;

export const DIGITAL_OCEAN_SERVER_STATUS: Readonly<Record<string, CloudServerStatus>> = {
  new: 'initializing',
  active: 'running',
  off: 'off',
  archive: 'off',
};

/** Names at DigitalOcean that differ from ours, so `rocky>=9` fits every provider. */
export const DIGITAL_OCEAN_DISTRIBUTIONS: Readonly<Record<string, string>> = {
  almalinux: 'alma',
  rockylinux: 'rocky',
  'rocky-linux': 'rocky',
};

/** The way back, for the ids of images. */
export const DIGITAL_OCEAN_IMAGE_PREFIXES: Readonly<Record<string, string>> = {
  alma: 'almalinux',
  rocky: 'rockylinux',
};

/** Memory, disk and load need the agent of DigitalOcean on the server. */
export const DIGITAL_OCEAN_METRIC_REQUESTS: ReadonlyArray<{
  key: DigitalOceanMetricKey;
  path: string;
  params?: Record<string, string>;
}> = [
  { key: 'cpu', path: 'cpu' },
  { key: 'bandwidthIn', path: 'bandwidth', params: { interface: 'public', direction: 'inbound' } },
  { key: 'bandwidthOut', path: 'bandwidth', params: { interface: 'public', direction: 'outbound' } },
  { key: 'memoryTotal', path: 'memory_total' },
  { key: 'memoryAvailable', path: 'memory_available' },
  { key: 'filesystemSize', path: 'filesystem_size' },
  { key: 'filesystemFree', path: 'filesystem_free' },
  { key: 'load1', path: 'load_1' },
  { key: 'load5', path: 'load_5' },
  { key: 'load15', path: 'load_15' },
];

/** Bandwidth is measured in megabits. */
export const DIGITAL_OCEAN_BYTES_PER_MEGABIT = 125_000;
