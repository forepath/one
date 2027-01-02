import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { FILES_SETTINGS } from '../constants/files.settings';
import type { StoredFileSigningKey } from '../types/stored-file.types';

const KEY_ID_PATTERN = /^[A-Za-z0-9_.-]{1,32}$/;

/**
 * Secrets that sign the entries of the register (HMAC-SHA256).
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

  constructor(@Inject(FILES_SETTINGS.token) private readonly settings: SettingsOf<typeof FILES_SETTINGS>) {}

  onModuleInit(): void {
    if (this.listKeys().length > 0 || this.findLegacySecret()) return;

    if (this.settings.environment?.toLowerCase() === 'production') {
      throw new Error('BILLING_FILE_SIGNING_KEYS or BILLING_FILE_SIGNING_SECRET is required in production');
    }

    this.logger.warn(
      'BILLING_FILE_SIGNING_KEYS / BILLING_FILE_SIGNING_SECRET are unset; file signatures will not be created',
    );
  }

  /** Secret that currently signs (first key of the ring, else the legacy secret); null = signing disabled. */
  findSecret(): string | null {
    return this.findCurrentKey()?.secret ?? this.findLegacySecret();
  }

  /** Current key-ring key (v2 signatures), or null when no key ring is configured. */
  findCurrentKey(): StoredFileSigningKey | null {
    return this.listKeys()[0] ?? null;
  }

  /** Key-ring key by id (verification of v2 signatures). */
  findKeyById(kid: string): StoredFileSigningKey | null {
    return this.listKeys().find((key) => key.kid === kid) ?? null;
  }

  /** The single secret of v1 signatures. */
  findLegacySecret(): string | null {
    return this.settings.signingSecret ?? null;
  }

  private listKeys(): StoredFileSigningKey[] {
    const keys: StoredFileSigningKey[] = [];

    for (const entry of this.settings.signingKeys?.split(',') ?? []) {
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
