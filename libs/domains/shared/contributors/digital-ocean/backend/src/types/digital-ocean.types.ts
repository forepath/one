export interface DigitalOceanRegion {
  name?: string;
  slug: string;
  available: boolean;
}

export interface DigitalOceanSize {
  slug: string;
  /** In megabytes. */
  memory: number;
  vcpus: number;
  disk: number;
  price_monthly: number;
  price_hourly: number;
  available: boolean;
  description?: string;
  deprecated?: boolean;
  regions?: string[];
}

/** Distribution image (`GET /images?type=distribution`). */
export interface DigitalOceanImage {
  slug?: string | null;
  distribution?: string | null;
  name?: string | null;
  regions?: string[] | null;
  status?: string | null;
  public?: boolean | null;
}

export interface DigitalOceanDroplet {
  id: number;
  name: string;
  status: string;
  created_at?: string;
  size_slug?: string;
  region?: { name: string; slug: string };
  networks?: { v4?: Array<{ ip_address: string; type: string }> };
  image?: Pick<DigitalOceanImage, 'slug' | 'distribution' | 'name'> | null;
}

export interface DigitalOceanAction {
  id: number;
  status: string;
}

export interface DigitalOceanSshKey {
  id: number;
  fingerprint: string;
  public_key: string;
}

/** One series of the monitoring API: `[unix seconds, "value"]`. */
export interface DigitalOceanMetricResult {
  metric?: Record<string, string>;
  values?: Array<[number, string]>;
}

export type DigitalOceanMetricKey =
  | 'cpu'
  | 'bandwidthIn'
  | 'bandwidthOut'
  | 'memoryTotal'
  | 'memoryAvailable'
  | 'filesystemSize'
  | 'filesystemFree'
  | 'load1'
  | 'load5'
  | 'load15';

export type DigitalOceanMetrics = Partial<Record<DigitalOceanMetricKey, DigitalOceanMetricResult[]>>;
