import type { SettingLabel } from '@forepath/shared/frontend/feature-settings';

/** Localized labels of the Interconnect settings (declared by the backend add-on module, tab Add-ons → Interconnect). */
export const INTERCONNECT_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER:Networks per customer`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER:Maximum number of interconnect networks a customer can create.`,
  },
  BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK:Members per network`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK:Maximum number of members (servers and external devices) of one network.`,
  },
  BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK:External members per network`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_MAX_EXTERNAL_MEMBERS_PER_NETWORK:Maximum number of external devices (WireGuard clients) of one network.`,
  },
  BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER:Links per member`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_MAX_LINKS_PER_MEMBER:Maximum number of mesh links of one server.`,
  },
  BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER:Announced subnets per member`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_MAX_SUBNETS_PER_MEMBER:Maximum number of subnets one member announces into a network.`,
  },
  BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK:Peerings per network`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_MAX_PEERINGS_PER_NETWORK:Maximum number of peerings with networks of other customers.`,
  },
  BILLING_INTERCONNECT_OVERLAY_POOL_V4: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_OVERLAY_POOL_V4:IPv4 overlay pool`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_OVERLAY_POOL_V4:Network the IPv4 ranges of new networks are allocated from.`,
  },
  BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH:Network prefix length`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH:Size of the IPv4 range of a new network (prefix length).`,
  },
  BILLING_INTERCONNECT_IPV6_ULA: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_IPV6_ULA:IPv6 overlay (ULA)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_IPV6_ULA:Give new networks an IPv6 /64 from a unique local /48 of the tenant.`,
  },
  BILLING_INTERCONNECT_PORT_RANGE_START: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_PORT_RANGE_START:Link ports: first port`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_PORT_RANGE_START:First UDP port of WireGuard and VXLAN links on the servers.`,
  },
  BILLING_INTERCONNECT_PORT_RANGE_END: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_PORT_RANGE_END:Link ports: last port`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_PORT_RANGE_END:Last UDP port of WireGuard and VXLAN links on the servers.`,
  },
  BILLING_INTERCONNECT_ASN_RANGE_START: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_ASN_RANGE_START:Private ASNs: first ASN`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_ASN_RANGE_START:First private AS number given to networks with dynamic routing.`,
  },
  BILLING_INTERCONNECT_ASN_RANGE_END: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_ASN_RANGE_END:Private ASNs: last ASN`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_ASN_RANGE_END:Last private AS number given to networks with dynamic routing.`,
  },
  BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED:Dynamic routing`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_DYNAMIC_ROUTING_ENABLED:Allow networks with dynamic routing (FRR with OSPF, BGP and BFD).`,
  },
  BILLING_INTERCONNECT_PEERING_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_PEERING_ENABLED:Peering between customers`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_PEERING_ENABLED:Allow customers to connect their networks with networks of other customers.`,
  },
  BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS:Peering invitations: validity (hours)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_PEERING_INVITATION_TTL_HOURS:How long a peering invitation can be accepted.`,
  },
  BILLING_INTERCONNECT_COLLECT_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_COLLECT_INTERVAL:Link state interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_COLLECT_INTERVAL:How often link state and traffic are collected.`,
  },
  BILLING_INTERCONNECT_COLLECT_CONCURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_COLLECT_CONCURRENCY:Link state concurrency`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_COLLECT_CONCURRENCY:Parallel link state requests.`,
  },
  BILLING_INTERCONNECT_RECONCILE_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_RECONCILE_INTERVAL:Reconcile interval (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_RECONCILE_INTERVAL:How often the servers are brought in line with their networks.`,
  },
  BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS:Link down after (seconds)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_HANDSHAKE_STALE_SECONDS:A WireGuard link without a handshake for this long counts as down.`,
  },
  BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS:Network change history: retention (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_INTERCONNECT_CHANGE_RETENTION_DAYS:Interconnect changes older than this are deleted from the history.`,
  },
};
