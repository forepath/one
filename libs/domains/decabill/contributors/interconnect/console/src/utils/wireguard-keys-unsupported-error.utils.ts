/** Raised when the browser has no X25519 in WebCrypto (the user can paste a public key instead). */
export class WireguardKeysUnsupportedError extends Error {
  constructor() {
    super('X25519 is not supported by this browser');
    this.name = 'WireguardKeysUnsupportedError';
  }
}
