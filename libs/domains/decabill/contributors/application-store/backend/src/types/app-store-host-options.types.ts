/** Kind of a server address offered for ports published on one address. */
export type AppStoreAddressKind = 'interconnect' | 'private' | 'public';

export interface AppStoreAddressOption {
  address: string;
  family: 'ipv4' | 'ipv6';
  interface: string;
  kind: AppStoreAddressKind;
}

export interface AppStoreNetworkOption {
  name: string;
  driver: string;
  scope: string;
  internal: boolean;
  /** Compose project the network belongs to (a Container Manager project of the customer), if any. */
  project: string | null;
}

export interface AppStoreHostOptions {
  /** Addresses of the server (Network Manager); null when they could not be read. */
  addresses: AppStoreAddressOption[] | null;
  /** Joinable Docker networks (Container Manager); null when they could not be read. */
  networks: AppStoreNetworkOption[] | null;
  /** What the server has (Container Manager); null when it could not be read. */
  resources: { cpus: number; memoryBytes: number; limitedMemoryBytes: number } | null;
}
