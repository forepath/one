import { randomBytes } from 'node:crypto';

import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';

import { MAX_ENTRIES } from '../../constants/interconnect-transit-secrets.constants';
import { TRANSIT_TTL_MS } from '../../constants/interconnect-transit-secrets.constants';
import type { TransitEntry } from '../../types/interconnect-tooling.types';

/**
 * Transit-only secrets (decision: never persisted): pre-shared keys of links per key generation, and BGP passwords
 * until the gateway applied them. Process memory only, per tenant, with a short expiry; never logged, never in the
 * database, the change history or the audit trail. A key that is gone before both ends applied it is replaced by a new
 * generation for both ends (the reconciler handles that).
 */
@Injectable()
export class InterconnectTransitSecretsService implements OnModuleDestroy {
  private readonly entries = new Map<string, TransitEntry>();

  onModuleDestroy(): void {
    this.entries.clear();
  }

  /** Random WireGuard pre-shared key (32 bytes, base64). */
  generatePsk(): string {
    return randomBytes(32).toString('base64');
  }

  /** Pre-shared key of a link generation; created when `create` and none exists. */
  psk(linkId: string, generation: number, create: boolean): string | null {
    const key = this.key('psk', `${linkId}:${generation}`);
    const existing = this.read(key);

    if (existing || !create) return existing;

    const value = this.generatePsk();

    this.write(key, value);

    return value;
  }

  /** Stores a key generated elsewhere (external members: in the browser). */
  putPsk(linkId: string, generation: number, value: string): void {
    this.write(this.key('psk', `${linkId}:${generation}`), value);
  }

  /** Forgets every generation of a link (both ends applied, or the link is gone). */
  dropPsk(linkId: string): void {
    const prefix = this.key('psk', `${linkId}:`);

    for (const key of [...this.entries.keys()]) {
      if (key.startsWith(prefix)) this.entries.delete(key);
    }
  }

  putBgpPassword(peerId: string, password: string): void {
    this.write(this.key('bgp', peerId), password);
  }

  bgpPassword(peerId: string): string | null {
    return this.read(this.key('bgp', peerId));
  }

  dropBgpPassword(peerId: string): void {
    this.entries.delete(this.key('bgp', peerId));
  }

  private key(kind: string, id: string): string {
    return `${getTenantIdOrDefault()}:${kind}:${id}`;
  }

  private read(key: string): string | null {
    const entry = this.entries.get(key);

    if (!entry) return null;

    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);

      return null;
    }

    return entry.value;
  }

  private write(key: string, value: string): void {
    if (this.entries.size >= MAX_ENTRIES) this.prune();

    this.entries.set(key, { value, expiresAt: Date.now() + TRANSIT_TTL_MS });
  }

  private prune(): void {
    const now = Date.now();

    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }

    // Still full: drop the oldest (Map keeps insertion order).
    while (this.entries.size >= MAX_ENTRIES) {
      const first = this.entries.keys().next().value;

      if (first === undefined) break;

      this.entries.delete(first);
    }
  }
}
