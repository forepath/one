import { randomBytes } from 'node:crypto';
import { domainToASCII } from 'node:url';

import { BadRequestException } from '@nestjs/common';

import type { AlertChannelKind, AlertCreatableChannelKind } from '../constants/alert-manager.constants';
import type { AlertChannelTarget } from '../entities/alert-channel.entity';

const EMAIL_PATTERN = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;

function invalid(code: string, message: string): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', code, message });
}

/** The domain is stored in one spelling (ASCII, no dot at the end), so that one address cannot appear as several. */
export function normalizeChannelEmail(value: unknown): string {
  const [local = '', domain = '', ...rest] = typeof value === 'string' ? value.trim().toLowerCase().split('@') : [];
  const ascii = rest.length === 0 ? domainToASCII(domain).replace(/\.$/, '') : '';
  const email = `${local}@${ascii}`;

  return email.length <= 254 && EMAIL_PATTERN.test(email)
    ? email
    : invalid('invalid_email', 'Enter a valid email address');
}

export function normalizeChannelUrl(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';

  try {
    const url = new URL(raw);

    if (raw.length <= 2048 && url.protocol === 'https:' && !url.username && !url.password) return url.toString();
  } catch {
    // Reported below.
  }

  return invalid('invalid_url', 'Enter a valid HTTPS address');
}

/** Target as stored. Omitted values keep what is stored (`previous`). */
export function normalizeChannelTarget(
  kind: AlertCreatableChannelKind,
  input: { email?: string; url?: string },
  previous?: AlertChannelTarget,
): AlertChannelTarget {
  if (kind === 'email') {
    return { email: input.email || !previous?.email ? normalizeChannelEmail(input.email) : previous.email };
  }

  const url = input.url || !previous?.url ? normalizeChannelUrl(input.url) : previous.url;

  return kind === 'webhook' ? { url, signingSecret: previous?.signingSecret ?? createSigningSecret() } : { url };
}

export function createSigningSecret(): string {
  return `whsec_${randomBytes(32).toString('base64url')}`;
}

/** What the console shows: the email address, or only the host of a URL (path and query can be access tokens). */
export function channelAddressLabel(
  kind: AlertChannelKind,
  target: AlertChannelTarget,
  loginEmail: string | null,
): string | null {
  if (kind === 'login_email') return loginEmail;

  if (kind === 'email') return target.email ?? null;

  try {
    return target.url ? `https://${new URL(target.url).host}/…` : null;
  } catch {
    return null;
  }
}

export function isEmailChannel(kind: AlertChannelKind): boolean {
  return kind === 'email' || kind === 'login_email';
}
