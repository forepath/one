import type {
  CloudCredential,
  CloudMetricChart,
  CloudServerStatus,
} from '@forepath/shared/backend/util-cloud-providers';

export const HETZNER_CREDENTIALS: readonly CloudCredential[] = [
  { key: 'HETZNER_API_TOKEN', name: 'apiToken', label: 'API token', secret: true },
];

export const HETZNER_LOCATIONS: Readonly<Record<string, string>> = {
  fsn1: 'Falkenstein',
  nbg1: 'Nuremberg',
  hel1: 'Helsinki',
  ash: 'Ashburn',
  hil: 'Hillsboro',
  sin: 'Singapore',
};

export const HETZNER_DEFAULT_LOCATION = 'fsn1';

/** Ubuntu releases that exist for both architectures. */
export const HETZNER_FALLBACK_IMAGES: readonly string[] = ['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04'];

/** Hetzner rejects longer user data ("Length must be between 0 and 32768"). */
export const HETZNER_MAX_USER_DATA_BYTES = 32 * 1024;

export const HETZNER_SERVER_STATUS: Readonly<Record<string, CloudServerStatus>> = {
  initializing: 'initializing',
  rebuilding: 'initializing',
  starting: 'starting',
  running: 'running',
  stopping: 'stopping',
  off: 'off',
  migrating: 'migrating',
  deleting: 'deleting',
};

export const HETZNER_METRIC_TYPES = 'cpu,disk,network';

/** What Hetzner measures without an agent on the server. The CPU is in percent of one core. */
export const HETZNER_METRIC_CHARTS: ReadonlyArray<
  Omit<CloudMetricChart, 'series'> & { series: ReadonlyArray<{ key: string; label: string; source: string }> }
> = [
  { key: 'cpu', title: 'CPU', unit: 'percent', series: [{ key: 'cpu', label: 'CPU', source: 'cpu' }] },
  {
    key: 'network-bandwidth',
    title: 'Network traffic',
    unit: 'bytes_per_second',
    series: [
      { key: 'in', label: 'Inbound', source: 'network.0.bandwidth.in' },
      { key: 'out', label: 'Outbound', source: 'network.0.bandwidth.out' },
    ],
  },
  {
    key: 'network-packets',
    title: 'Network packets',
    unit: 'packets_per_second',
    series: [
      { key: 'in', label: 'Inbound', source: 'network.0.pps.in' },
      { key: 'out', label: 'Outbound', source: 'network.0.pps.out' },
    ],
  },
  {
    key: 'disk-throughput',
    title: 'Disk throughput',
    unit: 'bytes_per_second',
    series: [
      { key: 'read', label: 'Read', source: 'disk.0.bandwidth.read' },
      { key: 'write', label: 'Write', source: 'disk.0.bandwidth.write' },
    ],
  },
  {
    key: 'disk-iops',
    title: 'Disk operations',
    unit: 'ops_per_second',
    series: [
      { key: 'read', label: 'Read', source: 'disk.0.iops.read' },
      { key: 'write', label: 'Write', source: 'disk.0.iops.write' },
    ],
  },
];
