import type { InterconnectTransport } from '../types/interconnect-model.types';

export const INTERCONNECT_DEFAULT_MTU: Readonly<Record<InterconnectTransport, number>> = {
  wireguard: 1420,
  gre: 1476,
  gretap: 1462,
  vxlan: 1450,
};
export const INTERCONNECT_MIN_MTU = 1280;
export const INTERCONNECT_MAX_MTU = 9000;
/** PersistentKeepalive of every WireGuard peer (keeps NAT mappings of external members open). */
export const INTERCONNECT_WIREGUARD_KEEPALIVE_SECONDS = 25;
/** VXLAN network identifiers (24 bit, 0 reserved). */
export const INTERCONNECT_VNI_MIN = 1;
export const INTERCONNECT_VNI_MAX = 16_777_215;
/** GRE keys (32 bit, 0 = no key). */
export const INTERCONNECT_GRE_KEY_MIN = 1;
export const INTERCONNECT_GRE_KEY_MAX = 4_294_967_295;
/** Private 4-byte ASNs (RFC 6996). */
export const INTERCONNECT_ASN_MIN = 4_200_000_000;
export const INTERCONNECT_ASN_MAX = 4_294_967_294;
/** Public / 2-byte ASNs accepted for external BGP peers. */
export const INTERCONNECT_PEER_ASN_MIN = 1;
export const INTERCONNECT_PEER_ASN_MAX = 4_294_967_294;
/** Default OSPF area. */
export const INTERCONNECT_DEFAULT_OSPF_AREA = '0.0.0.0';
/** Default route metric of announced subnets. */
export const INTERCONNECT_DEFAULT_SUBNET_METRIC = 100;
export const INTERCONNECT_MAX_METRIC = 65_535;

/** Encapsulation overhead per transport and underlay family (bytes). */
export const INTERCONNECT_TRANSPORT_OVERHEAD: Readonly<Record<InterconnectTransport, { ipv4: number; ipv6: number }>> =
  {
    wireguard: { ipv4: 60, ipv6: 80 },
    gre: { ipv4: 24, ipv6: 48 },
    gretap: { ipv4: 38, ipv6: 62 },
    vxlan: { ipv4: 50, ipv6: 70 },
  };
