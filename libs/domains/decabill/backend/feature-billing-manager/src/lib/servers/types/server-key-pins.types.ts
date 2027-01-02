/** Fingerprints of the SSH host keys, kept with the service. Answered by whoever owns the services. */
export interface ServerKeyPinsApi {
  /** `null` while no connection has pinned a key. */
  findFingerprint(serviceId: string): Promise<string | null>;
  /** Keeps a key that is already pinned. */
  pin(serviceId: string, fingerprint: string): Promise<void>;
  /** The next connection pins the key of the server again. */
  clear(serviceId: string): Promise<void>;
}
