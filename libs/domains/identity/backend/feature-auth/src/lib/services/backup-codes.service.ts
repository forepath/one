import { randomBytes, randomInt, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

import { Injectable } from '@nestjs/common';

import { UserBackupCodesRepository } from '../repositories/user-backup-codes.repository';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

/** Codes per generation. */
export const BACKUP_CODE_COUNT = 10;
/** Characters per code (shown as two groups of five: `XXXXX-XXXXX`). */
export const BACKUP_CODE_LENGTH = 10;
/** Unambiguous alphabet: no 0 / O, 1 / I (32 characters, 50 bits per code). */
export const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const NORMALIZED_PATTERN = /^[A-HJ-NP-Z2-9]{10}$/;
const HASH_BYTES = 32;

/** Uppercase code without separators / spaces, or null when it cannot be a backup code. */
export function normalizeBackupCode(input: string | undefined | null): string | null {
  const normalized = (input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  return NORMALIZED_PATTERN.test(normalized) ? normalized : null;
}

/** `ABCDEFGHJK` -> `ABCDE-FGHJK`. */
export function formatBackupCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export interface BackupCodesState {
  remaining: number;
  /** When the current codes were created; null when the user never generated any. */
  generatedAt: Date | null;
}

/**
 * Single-use 2FA backup codes. Codes are only returned once (on generation); the database keeps salted scrypt hashes.
 * All codes of a generation share one salt, so a check costs one key derivation; a used code is marked atomically.
 */
@Injectable()
export class BackupCodesService {
  constructor(private readonly repository: UserBackupCodesRepository) {}

  async getState(userId: string): Promise<BackupCodesState> {
    const batch = await this.repository.findBatch(userId);

    if (!batch) {
      return { remaining: 0, generatedAt: null };
    }

    return { remaining: await this.repository.countRemaining(userId), generatedAt: batch.createdAt };
  }

  async countRemaining(userId: string): Promise<number> {
    return this.repository.countRemaining(userId);
  }

  /** Creates a new batch (replacing the previous one) and returns the codes formatted for display. */
  async generate(userId: string): Promise<string[]> {
    const salt = randomBytes(16);
    const codes = Array.from({ length: BACKUP_CODE_COUNT }, () => this.randomCode());
    const codeHashes = await Promise.all(codes.map((code) => this.hash(code, salt)));

    await this.repository.replaceForUser(userId, {
      batchId: randomUUID(),
      salt: salt.toString('hex'),
      codeHashes: codeHashes.map((hash) => hash.toString('hex')),
    });

    return codes.map(formatBackupCode);
  }

  /** `true` when `input` is an unused code of the user; the code is used up. */
  async consume(userId: string, input: string | undefined): Promise<boolean> {
    const code = normalizeBackupCode(input);
    const batch = await this.repository.findBatch(userId);

    if (!code || !batch) {
      return false;
    }

    const hash = (await this.hash(code, Buffer.from(batch.salt, 'hex'))).toString('hex');

    return this.repository.consume(userId, hash);
  }

  async removeAll(userId: string): Promise<void> {
    await this.repository.removeAllForUser(userId);
  }

  private randomCode(): string {
    let code = '';

    for (let i = 0; i < BACKUP_CODE_LENGTH; i++) {
      code += BACKUP_CODE_ALPHABET[randomInt(BACKUP_CODE_ALPHABET.length)];
    }

    return code;
  }

  /** Salted scrypt hash (looked up by equality: the hash of a secret reveals nothing about other codes). */
  private hash(code: string, salt: Buffer): Promise<Buffer> {
    return scrypt(code, salt, HASH_BYTES);
  }
}
