import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'crypto';

import { isDevelopmentLikeEnvironment } from '@forepath/shared/backend/util-security';
import { Logger } from '@nestjs/common';
import { ValueTransformer } from 'typeorm';

const logger = new Logger('EncryptionTransformer');

export interface ProductionEncryptionKeyLogger {
  error(message: string): void;
}

/**
 * Validates `ENCRYPTION_KEY` and exits the process if it is missing or not a base64-encoded 32-byte key.
 * Applies to every production-like run: only an explicit `NODE_ENV=development` / `test` skips the check (those runs
 * may use the deterministic development key). An unset `NODE_ENV` counts as production.
 *
 * Call once at application bootstrap before any code uses encrypted columns.
 */
export function assertProductionEncryptionKeyOrExit(logger?: ProductionEncryptionKeyLogger): void {
  if (isDevelopmentLikeEnvironment()) {
    return;
  }

  const logError = (message: string): void => {
    if (logger) {
      logger.error(message);
    } else {
      process.stderr.write(`${message}\n`);
    }
  };
  const rawKey = process.env.ENCRYPTION_KEY;
  const envKeyB64 = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (envKeyB64.length === 0) {
    logError('FATAL: ENCRYPTION_KEY must be set unless NODE_ENV is development or test. Exiting.');
    process.exit(1);
  }

  const key = Buffer.from(envKeyB64, 'base64');

  if (key.length !== 32) {
    logError('FATAL: ENCRYPTION_KEY must be base64-encoded 32 bytes (AES-256). Exiting.');
    process.exit(1);
  }
}

const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const DEVELOPMENT_FALLBACK_KEY_BYTE = 0x11;

export interface EncryptionTransformerOptions {
  /** Name used in warnings (for example `entity.column`); defaults to a generic label. */
  label?: string;
}

/**
 * Resolves the AES-256 key. A configured `ENCRYPTION_KEY` is validated immediately (a malformed key is a deployment
 * error). Without one, development / test runs use a deterministic key; every other run fails on first use (the
 * bootstrap guard {@link assertProductionEncryptionKeyOrExit} stops the process before that).
 */
function resolveEncryptionKey(): () => Buffer {
  const envKeyB64 = process.env.ENCRYPTION_KEY?.trim();

  if (envKeyB64) {
    const key = Buffer.from(envKeyB64, 'base64');

    if (key.length !== 32) {
      throw new Error('ENCRYPTION_KEY must decode to 32 bytes (AES-256).');
    }

    return () => key;
  }

  return () => {
    if (!isDevelopmentLikeEnvironment()) {
      throw new Error(
        'ENCRYPTION_KEY is not set; the development fallback key is only used when NODE_ENV is development or test.',
      );
    }

    return Buffer.alloc(32, DEVELOPMENT_FALLBACK_KEY_BYTE);
  };
}

/** An own key per purpose, so that nothing else is ever signed or encrypted with the same one. */
export function deriveKey(purpose: string): Buffer {
  return createHmac('sha256', resolveEncryptionKey()()).update(purpose).digest();
}

/** `true` when the value has the exact `iv:tag:data` shape written by {@link createAes256GcmTransformer}. */
function parseCiphertext(stored: string): { iv: Buffer; tag: Buffer; data: Buffer } | null {
  const parts = stored.split(':');

  if (parts.length !== 3 || !parts.every((part) => BASE64_PATTERN.test(part))) {
    return null;
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');

  if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) {
    return null;
  }

  return { iv, tag, data: Buffer.from(dataB64, 'base64') };
}

/**
 * Creates a ColumnTransformer that transparently encrypts/decrypts string values using AES-256-GCM.
 * - Encryption key is read from process.env.ENCRYPTION_KEY as base64 (32 bytes required).
 * - Stored format: base64(iv):base64(tag):base64(ciphertext)
 * - Values that are not in that format are legacy plaintext (rows written before the column was encrypted, needed by
 *   migrations): they are returned as-is and a warning is logged once per transformer (column).
 * - Ciphertext that fails authentication (wrong key, tampered value) throws: it is never replaced by another value.
 *
 * IMPORTANT: Ensure ENCRYPTION_KEY is set to a secure, random 32-byte value (base64 encoded) in production.
 */
export function createAes256GcmTransformer(options: EncryptionTransformerOptions = {}): ValueTransformer {
  const getKey = resolveEncryptionKey();
  const label = options.label ?? 'encrypted column';
  let legacyWarningLogged = false;

  return {
    to(plain?: string | null): string | null {
      if (plain == null) return plain as null;

      if (plain === '') return '';

      const iv = randomBytes(GCM_IV_BYTES); // 96-bit nonce recommended for GCM
      const cipher = createCipheriv('aes-256-gcm', getKey(), iv);
      const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();

      // Store as iv:tag:data (all base64)
      return `${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
    },
    from(stored?: string | null): string | null {
      if (stored == null) return stored as null;

      if (stored === '') return '';

      const parsed = parseCiphertext(stored);

      if (!parsed) {
        if (!legacyWarningLogged) {
          legacyWarningLogged = true;
          logger.warn(`${label}: read a legacy plaintext value; it is encrypted on the next save.`);
        }

        return stored;
      }

      const decipher = createDecipheriv('aes-256-gcm', getKey(), parsed.iv);

      decipher.setAuthTag(parsed.tag);
      const decrypted = Buffer.concat([decipher.update(parsed.data), decipher.final()]);

      return decrypted.toString('utf8');
    },
  };
}

/**
 * Creates a ColumnTransformer that encrypts/decrypts a JSON object (Record<string, unknown>) using AES-256-GCM.
 * Serializes the object to JSON before encrypting; decrypts and parses on read.
 * Uses the same ENCRYPTION_KEY as createAes256GcmTransformer.
 *
 * A value that cannot be decrypted (wrong / rotated `ENCRYPTION_KEY`, tampering) or parsed throws instead of reading
 * as `{}`: an empty object would silently overwrite the stored secrets on the next save.
 */
export function createJsonAes256GcmTransformer(options: EncryptionTransformerOptions = {}): ValueTransformer {
  const label = options.label ?? 'encrypted JSON column';
  const gcm = createAes256GcmTransformer({ label });

  return {
    to(value: Record<string, unknown> | null | undefined): string | null {
      if (value == null) return null;

      const json = JSON.stringify(value);

      return gcm.to(json) as string | null;
    },
    from(stored: string | null | undefined): Record<string, unknown> {
      if (stored == null) return {};

      let dec: string | null;

      try {
        dec = gcm.from(stored);
      } catch {
        logger.error(`${label}: stored value cannot be decrypted (wrong ENCRYPTION_KEY or tampered value).`);
        throw new Error(`${label}: stored value cannot be decrypted`);
      }

      if (dec == null || dec === '') return {};

      try {
        return JSON.parse(dec) as Record<string, unknown>;
      } catch {
        logger.error(`${label}: decrypted value is not valid JSON.`);
        throw new Error(`${label}: stored value is not valid JSON`);
      }
    },
  };
}
