/** Ports that are in use on a server, or soon will be. */
export interface PortClaim {
  /** TCP and UDP when missing. */
  protocol?: 'tcp' | 'udp';
  from: number;
  /** The last port, `from` for a single one. */
  to: number;
  /** What takes the ports, as people read it: the name of an add-on or of an application. */
  label: string;
}

export interface PortClaimSource {
  /** From the contributor's own records, without asking the server. */
  listPortClaims(serviceId: string): Promise<PortClaim[]>;
}
