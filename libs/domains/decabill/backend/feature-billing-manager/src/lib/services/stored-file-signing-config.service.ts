import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

/** One key of the stored-file signing key ring. */
export interface StoredFileSigningKey {
  kid: string;
  secret: string;
}

const KEY_ID_PATTERN = /^[A-Za-z0-9_.-]{1,32}$/;

/**
 * Secrets of the stored-file registry signatures (HMAC-SHA256).
 *
 * - `BILLING_FILE_SIGNING_KEYS`: key ring `kid:secret,kid:secret,...`; the first key signs (v2 signatures name the
 *   key id), every key verifies. Rotate by putting a new key first and keeping the old ones while files signed with
 *   them must verify.
 * - `BILLING_FILE_SIGNING_SECRET`: the original single secret. Without a key ring it keeps signing v1 signatures;
 *   with one it only verifies v1 signatures made before.
 *
 * Production fails closed when neither is set.
 */
@Injectable()
export class StoredFileSigningConfigService implements OnModuleInit {
  private readonly logger = new Logger(StoredFileSigningConfigService.name);

  onModuleInit(): void {
    const isProd = (process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
    const ring = this.keyRing();

    if (!ring.length && !this.legacySecret()) {
      if (isProd) {
        throw new Error('BILLING_FILE_SIGNING_KEYS or BILLING_FILE_SIGNING_SECRET is required in production');
      }

      this.logger.warn(
        'BILLING_FILE_SIGNING_KEYS / BILLING_FILE_SIGNING_SECRET are unset; file signatures will not be created',
      );
    }
  }

  /** Secret that currently signs (first key of the ring, else the legacy secret); null = signing disabled. */
  getSecret(): string | null {
    return this.currentKey()?.secret ?? this.legacySecret();
  }

  requireSecret(): string {
    const secret = this.getSecret();

    if (!secret) {
      throw new Error('BILLING_FILE_SIGNING_KEYS or BILLING_FILE_SIGNING_SECRET is not configured');
    }

    return secret;
  }

  /** Current key-ring key (v2 signatures), or null when no key ring is configured. */
  currentKey(): StoredFileSigningKey | null {
    return this.keyRing()[0] ?? null;
  }

  /** Key-ring key by id (verification of v2 signatures). */
  keyById(kid: string): StoredFileSigningKey | null {
    return this.keyRing().find((key) => key.kid === kid) ?? null;
  }

  /** The single secret of v1 signatures. */
  legacySecret(): string | null {
    const value = process.env.BILLING_FILE_SIGNING_SECRET?.trim();

    return value && value.length > 0 ? value : null;
  }

  private keyRing(): StoredFileSigningKey[] {
    const raw = process.env.BILLING_FILE_SIGNING_KEYS?.trim();

    if (!raw) {
      return [];
    }

    const keys: StoredFileSigningKey[] = [];

    for (const entry of raw.split(',')) {
      const separator = entry.indexOf(':');
      const kid = entry.slice(0, separator).trim();
      const secret = entry.slice(separator + 1).trim();

      if (separator <= 0 || !KEY_ID_PATTERN.test(kid) || secret.length < 16) {
        this.logger.warn(
          'Ignoring an invalid BILLING_FILE_SIGNING_KEYS entry (expected kid:secret, secret >= 16 chars)',
        );
        continue;
      }

      keys.push({ kid, secret });
    }

    return keys;
  }
}
