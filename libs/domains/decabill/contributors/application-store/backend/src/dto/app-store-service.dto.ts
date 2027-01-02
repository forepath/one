import type { AppInstallationDto } from './app-installation.dto';
/** What installations of a service can bind to (`GET .../application-store/host-options`). */
export interface AppStoreHostOptionsDto {
  /** Addresses of the server (Network Manager), private and Interconnect first; null when they could not be read. */
  addresses: Array<{
    address: string;
    family: 'ipv4' | 'ipv6';
    interface: string;
    kind: 'interconnect' | 'private' | 'public';
  }> | null;
  /** Existing Docker networks applications can join (no Docker or add-on networks); null when they could not be read. */
  networks: Array<{ name: string; driver: string; scope: string; internal: boolean; project: string | null }> | null;
  /** What the server has and what its containers may use already; null when it could not be read. */
  resources: { cpus: number; memoryBytes: number; limitedMemoryBytes: number } | null;
  /** Free installation name for the form (`adjective-noun`, not reserved). */
  suggestedName: string;
}

export interface AppStoreServiceOverviewDto {
  installations: AppInstallationDto[];
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
  /** Hostname of the service (`hostname.zone`). */
  serviceFqdn: string | null;
  /** The service's own hostname is used by this installation (one per service). */
  serviceHostnameUsedBy: string | null;
  /** DNS Manager domains of the service the caller can add records to (hostname picker). */
  /** Writable DNS Manager domains: subdomains of platform zones and the customer's own zones. */
  dnsGrants: Array<{ id: string; root: string; zoneKind: 'platform' | 'customer'; zoneStatus: string }>;
  /** Random web addresses can be leased (a hostname zone is usable and the server has a public IPv4 address). */
  randomHostnames: boolean;
  limits: { maxInstallations: number };
}

export interface AppStoreServiceTargetDto {
  subscriptionId: string;
  itemId: string;
  label: string;
  osImage: string | null;
  compatible: boolean;
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
}
