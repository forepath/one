export type CloudProviderId = 'vultr' | 'linode' | 'aws' | 'azure' | 'dataforest';

export type CloudArchitecture = 'x86' | 'arm';

/** Server status in the vocabulary both products use for every provider. */
export type CloudServerStatus =
  | 'initializing'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'off'
  | 'migrating'
  | 'deleting'
  | 'unknown';

export interface CloudLocation {
  id: string;
  name: string;
  city?: string;
  country?: string;
}

export interface CloudServerType {
  id: string;
  name: string;
  cores: number;
  /** RAM in GB. */
  memory: number;
  /** System disk in GB. */
  disk: number;
  priceMonthly?: number;
  priceHourly?: number;
  /** ISO 4217 currency of the prices. */
  currency: string;
  architecture?: CloudArchitecture;
  description?: string;
}

export interface CloudServerTypeQuery {
  /** Only types offered in this region, at its prices. */
  region?: string;
  /** System disk size in GB; providers that bill the disk separately include it in the price. */
  diskSizeGb?: number;
}

export interface CloudOsImage {
  /** Lower-case distribution (`ubuntu`, `debian`, `alma`, `rocky`, `centos-stream`). */
  distribution: string;
  version: string;
  /** Provider reference passed back to {@link CloudProviderClient.createServer}. */
  ref: string;
  label: string;
  architectures: CloudArchitecture[];
}

export interface CloudAvailability {
  isAvailable: boolean;
  reason?: string;
  availableTypes?: string[];
}

export interface CreateCloudServerInput {
  name: string;
  region: string;
  serverType: string;
  /** Canonical image id (`ubuntu-26.04`) or a reference returned by `listOsImages`. */
  image: string;
  /** Plain-text cloud-init user data. */
  userData: string;
  /** OpenSSH public key that gets root access. */
  sshPublicKey?: string;
  /** System disk size in GB (AWS and Azure only). */
  diskSizeGb?: number;
  /** Existing security group of the account (AWS: `sg-…`, Azure: resource id of a network security group). */
  securityGroupId?: string;
  /** Existing subnet of the account (AWS only; the default VPC is used otherwise). */
  subnetId?: string;
  /**
   * Called as soon as the id is known, which can be minutes before the server is ready: store it, so an interrupted
   * creation leaves a server that can still be found and removed.
   */
  onServerId?: (serverId: string) => Promise<void>;
}

export interface CloudServer {
  serverId: string;
  name: string;
  status: CloudServerStatus;
  /** Raw provider status, for display and logs. */
  providerStatus: string;
  /** Empty while the provider has not assigned one. */
  publicIp: string;
  privateIp?: string;
  region?: string;
  serverType?: string;
  imageRef?: string;
}

export type CloudMetricUnit = 'percent' | 'bytes' | 'bytes_per_second' | 'ops_per_second';

export interface CloudMetricChart {
  key: string;
  title: string;
  unit: CloudMetricUnit;
  /** Points are `[unix milliseconds, value]`, ascending. */
  series: Array<{ key: string; label: string; points: Array<[number, number]> }>;
}

export interface CloudMetricQuery {
  from: Date;
  to: Date;
  stepSeconds: number;
}

export type CloudCredentialCheck = 'valid' | 'missing' | 'rejected' | 'read_only' | 'unreachable';

/** One account at one provider. Credentials are fixed for the lifetime of the client. */
export interface CloudProviderClient {
  readonly providerId: CloudProviderId;
  listLocations(): Promise<CloudLocation[]>;
  listServerTypes(query?: CloudServerTypeQuery): Promise<CloudServerType[]>;
  listOsImages(): Promise<CloudOsImage[]>;
  checkAvailability(region: string, serverType: string): Promise<CloudAvailability>;
  /** Creates the server and everything it needs; a failure removes what was already created. */
  createServer(input: CreateCloudServerInput): Promise<{ serverId: string }>;
  /** Removes the server with everything created for it. Succeeds when it is already gone. */
  deleteServer(serverId: string): Promise<void>;
  getServer(serverId: string): Promise<CloudServer>;
  startServer(serverId: string): Promise<void>;
  stopServer(serverId: string): Promise<void>;
  restartServer(serverId: string): Promise<void>;
  /** Changes the server type in place, keeps the IP address and restores the power state. */
  changeServerType(serverId: string, serverType: string): Promise<void>;
  getMetrics(serverId: string, query: CloudMetricQuery): Promise<CloudMetricChart[]>;
  /** Checks that the credentials are accepted and may create servers, without side effects. */
  verifyCredentials(): Promise<CloudCredentialCheck>;
}

/** Timing of polling loops; shortened in tests. */
export interface CloudClientOptions {
  pollIntervalMs?: number;
}
