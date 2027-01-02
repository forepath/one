import { MAX_SERVICE_ALIAS_LENGTH } from './constants/service-name.constants';
import { domainToUnicode } from 'node:url';

import { BadRequestException } from '@nestjs/common';

import { resolveItemProvider } from './provider-selection.utils';
import { isDomainProvider } from './service-kind.utils';

/** Control characters (incl. line breaks) and characters that change the direction of the text around the name. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN_ALIAS_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

type NamedItem = Parameters<typeof resolveItemProvider>[0] & { configSnapshot?: Record<string, unknown> | null };

/** Domain a domain service was ordered for, as customers read it (`münchen.example`); null for servers. */
export function domainNameOfItem(item: NamedItem): string | null {
  if (!isDomainProvider(resolveItemProvider(item))) return null;

  const domain = item.configSnapshot?.['domain'];

  if (typeof domain !== 'string' || !domain.trim()) return null;

  return domainToUnicode(domain.trim()) || domain.trim();
}

/** What a service is called without an alias: the domain of a domain service, else the plan. */
export function serviceDefaultName(item: NamedItem, planName?: string | null): string | null {
  return domainNameOfItem(item) ?? (planName?.trim() || null);
}

/** Whether a name contains characters that could fake or break the text around it (in lists, emails and chats). */
export function hasForbiddenNameCharacters(name: string): boolean {
  return FORBIDDEN_ALIAS_CHARACTERS.test(name);
}

/** Alias as stored: trimmed, empty clears it; refuses control characters and names over the limit. */
export function normalizeServiceAlias(alias: string | null | undefined): string | null {
  const trimmed = alias?.trim();

  if (!trimmed) return null;

  if (trimmed.length > MAX_SERVICE_ALIAS_LENGTH) {
    throw new BadRequestException(`Display name must be at most ${MAX_SERVICE_ALIAS_LENGTH} characters`);
  }

  if (hasForbiddenNameCharacters(trimmed)) {
    throw new BadRequestException('Display name must not contain control characters or line breaks');
  }

  return trimmed;
}
