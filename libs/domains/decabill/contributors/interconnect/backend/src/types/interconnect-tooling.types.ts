/** Result of the tooling install: the host's public key (the private key never leaves it) and the WireGuard probe. */
export interface InterconnectInstallResult {
  publicKey: string | null;
  wireguardAvailable: boolean;
}

export type InterconnectFrrInstallResult = 'ready' | 'foreign' | 'unavailable';

export interface TransitEntry {
  value: string;
  expiresAt: number;
}
