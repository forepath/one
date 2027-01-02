import type { NETWORK_DETECT_SECTIONS } from '../constants/network-detect.constants';

export type NetworkDetectSection = (typeof NETWORK_DETECT_SECTIONS)[number];

/**
 * How firewalld expresses a rule:
 * - `rich`: rich rule of the default zone (input rules without interface),
 * - `zone-interface`: input "accept everything from this interface" bound to the Decabill zone (target ACCEPT),
 * - `forward-out` / `forward-in`: rich rule of the Decabill policy for traffic leaving / entering the Decabill zone
 *   (interfaces of forward rules are matched by their zone membership, not by name),
 * - `unsupported-*`: cannot be expressed (see {@link backendSupportsRule}).
 */
export type FirewalldRuleKind =
  | 'rich'
  | 'zone-interface'
  | 'forward-out'
  | 'forward-in'
  | 'unsupported-interface'
  | 'unsupported-forward';
