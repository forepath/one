/** The host name of a service and where its record is. */
export interface ServiceHostname {
  id: string;
  hostname?: string | null;
  dnsZoneId?: string | null;
  dnsRecordRef?: string | null;
}

/** Host names as the services keep them. Answered by whoever owns the services. */
export interface DnsServicesApi {
  /** Services with a host name in the zone. */
  countByDnsZoneId(zoneId: string): Promise<number>;
  /** `null` removes the host name. */
  updateHostname(serviceId: string, hostname: string | null): Promise<unknown>;
  /** Where the record of the host name is. */
  updateDnsTarget(serviceId: string, zoneId: string | null, recordRef: string | null): Promise<void>;
}
