export interface HetznerLocation {
  name: string;
  description?: string;
  country?: string;
  city?: string;
}

export interface HetznerServerType {
  name: string;
  description?: string;
  cores: number;
  memory: number;
  disk: number;
  deprecated?: boolean;
  architecture?: string;
  prices: Array<{
    location: string;
    price_hourly?: { gross: number | string };
    price_monthly?: { gross: number | string };
  }>;
}

/** System image (`GET /images?type=system`). */
export interface HetznerImage {
  name?: string | null;
  description?: string | null;
  os_flavor?: string | null;
  os_version?: string | null;
  architecture?: string | null;
  deprecated?: string | null;
  status?: string | null;
  type?: string | null;
}

export interface HetznerServer {
  id: number;
  name: string;
  status: string;
  public_net?: { ipv4?: { ip: string } | null };
  private_net?: Array<{ ip: string }>;
  server_type?: { name: string };
  /** Newer answers have the location here, older ones in `datacenter`. */
  location?: Pick<HetznerLocation, 'name' | 'city'>;
  datacenter?: { name: string; location?: Pick<HetznerLocation, 'name' | 'city'> };
  image?: Pick<HetznerImage, 'name' | 'description'> | null;
}

export interface HetznerAction {
  id: number;
  status: 'running' | 'success' | 'error';
  error?: { message?: string } | null;
}

/** Time series by name: `[unix seconds, "value"]`. */
export type HetznerTimeSeries = Record<string, { values?: Array<[number, string]> } | undefined>;
