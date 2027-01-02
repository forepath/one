import { INTERCONNECT_SETTINGS } from '../constants/interconnect.settings';

const DEFAULT_PORT_RANGE = { start: 51_820, end: 52_819 };
const DEFAULT_ASN_RANGE = { start: 4_200_000_000, end: 4_200_099_999 };

/** Prefix length of new networks. It is never shorter than the pool itself. */
export function interconnectNetworkPrefixLength(): number {
  const { networkPrefixLength, overlayPoolV4 } = INTERCONNECT_SETTINGS.values;

  return Math.max(networkPrefixLength, Number.parseInt(overlayPoolV4.split('/')[1], 10));
}

/** UDP ports of links. A reversed range becomes the default. */
export function interconnectPortRange(): { start: number; end: number } {
  const { portRangeStart: start, portRangeEnd: end } = INTERCONNECT_SETTINGS.values;

  return start <= end ? { start, end } : { ...DEFAULT_PORT_RANGE };
}

/** Private AS numbers of networks with dynamic routing. A reversed range becomes the default. */
export function interconnectAsnRange(): { start: number; end: number } {
  const { asnRangeStart: start, asnRangeEnd: end } = INTERCONNECT_SETTINGS.values;

  return start <= end ? { start, end } : { ...DEFAULT_ASN_RANGE };
}
