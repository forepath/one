export const INTERCONNECT_NOTICE_JOIN_FAILED = 'interconnect.join_failed';
export const INTERCONNECT_NOTICE_LINK_DOWN = 'interconnect.link_down';
export const INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE = 'interconnect.wireguard_unavailable';

/** Recovery notices (`<code>.resolved`) sent when an open notice of the service resolves (plain-text fallbacks). */
export const INTERCONNECT_RECOVERY_JOINED = {
  defaultMessage: {
    en: 'The server joined its Interconnect network.',
    de: 'Der Server ist seinem Interconnect-Netzwerk beigetreten.',
  },
} as const;
export const INTERCONNECT_RECOVERY_LINKS_UP = {
  defaultMessage: {
    en: 'All Interconnect links of this server are up again.',
    de: 'Alle Interconnect-Verbindungen dieses Servers sind wieder aktiv.',
  },
} as const;
export const INTERCONNECT_RECOVERY_WIREGUARD_AVAILABLE = {
  defaultMessage: {
    en: 'WireGuard is available on this server again.',
    de: 'WireGuard ist auf diesem Server wieder verfügbar.',
  },
} as const;
