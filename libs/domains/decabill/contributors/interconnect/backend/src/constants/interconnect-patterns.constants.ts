/** WireGuard key (public key or pre-shared key): base64 of 32 bytes. */
export const WIREGUARD_KEY_PATTERN = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;
export const CIDR_LIKE = /^[0-9a-fA-F:.]+\/\d{1,3}$/;
