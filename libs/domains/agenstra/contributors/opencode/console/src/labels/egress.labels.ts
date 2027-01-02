import type { EgressFlagRow, EgressListRow } from '../types/editor.types';

/** Settings for web traffic that are on or off, with the name that the effective policy has for them. */
export function egressFlagRows(): readonly EgressFlagRow[] {
  return [
    {
      key: 'block_private_networks',
      hint: 'blockPrivateNetworks',
      title: $localize`:@@opencode-fieldEgressBlockPrivate:Block private networks`,
      help: $localize`:@@opencode-fieldEgressBlockPrivateHelp:Deny loopback, private and metadata addresses unless allowed`,
    },
    {
      key: 'block_ip_literals',
      hint: 'blockIpLiterals',
      title: $localize`:@@opencode-fieldEgressBlockIpLiterals:Block IP literals`,
      help: $localize`:@@opencode-fieldEgressBlockIpLiteralsHelp:Deny raw IP addresses (and TLS without hostname) unless allowed`,
    },
    {
      key: 'log_allowed',
      hint: 'logAllowed',
      title: $localize`:@@opencode-fieldEgressLogAllowed:Record allowed traffic`,
      help: $localize`:@@opencode-fieldEgressLogAllowedHelp:Also log allowed destinations (blocks are always logged)`,
    },
  ];
}

/** Lists of destinations. */
export function egressListRows(): readonly EgressListRow[] {
  return [
    {
      key: 'deny_hosts',
      title: $localize`:@@opencode-fieldEgressDenyHosts:Denylist`,
      help: $localize`:@@opencode-fieldEgressDenyHostsHelp:Hosts (incl. subdomains), IPs or CIDRs, one per line. Always wins.`,
    },
    {
      key: 'allow_hosts',
      title: $localize`:@@opencode-fieldEgressAllowHosts:Allowlist`,
      help: $localize`:@@opencode-fieldEgressAllowHostsHelp:If set, only these are reachable. Same syntax as the denylist.`,
    },
    {
      key: 'deny_url_patterns',
      title: $localize`:@@opencode-fieldEgressDenyUrlPatterns:Blocked plain-HTTP URL patterns`,
      help: $localize`:@@opencode-fieldEgressDenyUrlPatternsHelp:Regexes for http:// URLs (HTTPS paths are hidden), one per line`,
    },
  ];
}
