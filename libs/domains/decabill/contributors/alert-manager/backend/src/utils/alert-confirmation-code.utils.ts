import { randomInt, timingSafeEqual } from 'node:crypto';

import type { ConflictException } from '@nestjs/common';

import { ALERT_CODE_RESEND_MS } from '../constants/alert-manager.constants';
import type { AlertChannelEntity } from '../entities/alert-channel.entity';

import { alertConflict } from './alert-errors.utils';

const CONFIRMATION_CODE_LENGTH = 6;
const ALPHANUMERIC_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const CODE_PATTERN = /^[A-Z0-9]{6}$/;

/** Code that proves that an email address belongs to the customer. */
export function generateAlertCode(): string {
  let code = '';

  for (let i = 0; i < CONFIRMATION_CODE_LENGTH; i++) {
    code += ALPHANUMERIC_CHARS[randomInt(0, ALPHANUMERIC_CHARS.length)];
  }

  return code;
}

/** Compares in constant time, whatever the spelling. */
export function isAlertCode(code: string, storedCode: string | null | undefined): boolean {
  const normalized = code.trim().toUpperCase();

  if (!storedCode || !CODE_PATTERN.test(normalized)) {
    return false;
  }

  const storedNormalized = storedCode.trim().toUpperCase();
  const inputBuffer = Buffer.from(normalized, 'utf8');
  const storedBuffer = Buffer.from(storedNormalized, 'utf8');

  if (inputBuffer.length !== storedBuffer.length) {
    return false;
  }

  return timingSafeEqual(inputBuffer, storedBuffer);
}

/** Refuses another code right after the last one (409 `code_recent`). */
export function assertAlertCodeNotRecent(row: AlertChannelEntity, now: Date): void {
  if (row.confirmationSentAt && now.getTime() - row.confirmationSentAt.getTime() < ALERT_CODE_RESEND_MS) {
    throw alertCodeRecent();
  }
}

export function alertCodeRecent(): ConflictException {
  return alertConflict('code_recent', 'A code was sent just now. Try again in a moment.');
}
