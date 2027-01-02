/** base64 of 32 bytes (44 characters, `=` padded; the last character before `=` carries only 4 bits). */
export const WIREGUARD_KEY_PATTERN = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;
export const X25519_BYTES = 32;

/** Placeholders of a template without the private / pre-shared key (the user fills them in locally). */
export const WIREGUARD_PRIVATE_KEY_PLACEHOLDER = '<your private key>';
export const WIREGUARD_PRESHARED_KEY_PLACEHOLDER = '<the pre-shared key>';
