/** A tunnel between the customer's own servers that ends on a server, for example a link of Interconnect. */
export type HostTunnel =
  /** Checks every packet itself (WireGuard): open for any address, the other side may change its own. */
  | { protocol: 'udp'; port: number; peer: null }
  /** Does not check who sends (VXLAN, GRE): only open for the address of the other side. */
  | { protocol: 'udp'; port: number; peer: string }
  | { protocol: 'gre'; peer: string };

/** Interfaces that an add-on creates itself. Network shows who owns them and never changes them. */
export interface NetworkInterfaceOwner {
  /** Start of the name, at most 14 characters. */
  prefix: string;
  /** Name of the add-on that the user sees. */
  label: string;
}

/** Tunnels between the customer's own servers that end on a service. IDS / IPS never blocks them. */
export interface HostTunnelSource {
  listTunnels(serviceId: string): Promise<HostTunnel[]>;
}
