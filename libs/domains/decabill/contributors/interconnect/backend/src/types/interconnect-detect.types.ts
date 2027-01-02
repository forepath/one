import type { INTERCONNECT_DETECT_SECTIONS } from '../constants/host/interconnect-detect.constants';

export type InterconnectDetectSection = (typeof INTERCONNECT_DETECT_SECTIONS)[number];

export interface DetectedWireguardPeer {
  publicKey: string;
  endpoint: string | null;
  allowedIps: string[];
  /** Unix seconds of the latest handshake (null: never). */
  latestHandshake: number | null;
  rxBytes: number;
  txBytes: number;
  keepalive: number | null;
}

export interface DetectedWireguardInterface {
  interface: string;
  publicKey: string | null;
  listenPort: number | null;
  peers: DetectedWireguardPeer[];
}

export interface DetectedInterconnectLink {
  name: string;
  /** `wireguard`, `gre`, `ip6gre`, `gretap`, `ip6gretap`, `vxlan` or what the kernel reports. */
  kind: string | null;
  state: string;
  up: boolean;
  mtu: number | null;
  local: string | null;
  remote: string | null;
  vni: number | null;
  port: number | null;
  key: number | null;
  rxBytes: number | null;
  txBytes: number | null;
}

export interface DetectedFrrState {
  installed: boolean;
  active: boolean;
  /** frr.conf is Decabill's. */
  managed: boolean;
  /** frr.conf has routing configuration Decabill did not write (dynamic mode refused). */
  foreign: boolean;
  ospfNeighbors: { neighborId: string; state: string; interface: string | null }[];
  bgpPeers: { address: string; state: string; prefixesReceived: number | null }[];
  bfdPeers: { peer: string; status: string }[];
}

export interface InterconnectDetectResult {
  toolingInstalled: boolean;
  /** The apply program on the host differs from this release (reinstalled automatically). */
  toolingOutdated: boolean;
  configured: boolean;
  wireguardTools: boolean;
  /** WireGuard links can be created (false on EL10 with RHEL-84185). */
  wireguardAvailable: boolean;
  publicKey: string | null;
  wireguard: DetectedWireguardInterface[];
  links: DetectedInterconnectLink[];
  policy: { loaded: boolean; ruleCount: number };
  frr: DetectedFrrState;
}
