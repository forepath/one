import {
  type RegistrarContact,
  type RegistrarContacts,
  type RegistrarDomain,
  RegistrarError,
  splitPhone,
} from '@forepath/decabill/backend/util-contributor-host';

import type { DynadotDomainInfo, DynadotEnvelope } from '../types/dynadot.types';

/** The text of the registrar is only matched, never passed on: it may repeat contact data. */
export function refusal(status: number, envelope: DynadotEnvelope): RegistrarError {
  const description = (envelope.data?.['error'] as { description?: string } | undefined)?.description;
  const text = `${envelope.message ?? ''} ${description ?? ''}`;

  if (status === 429) return new RegistrarError('Dynadot: too many requests', 'not_sent', 'rate_limited');

  if (status >= 500) return new RegistrarError(`Dynadot: server error ${status}`, 'unknown', 'unreachable');

  if (/\bip\b.*(allow|whitelist|permit)/i.test(text)) {
    return new RegistrarError('Dynadot: address not allowed', 'refused', 'ip_not_allowed');
  }

  if (status === 401 || status === 403) {
    return new RegistrarError('Dynadot: credentials rejected', 'refused', 'credentials_rejected');
  }

  if (/insufficient|not enough|balance/i.test(text)) {
    return new RegistrarError('Dynadot: balance too low', 'refused', 'insufficient_balance');
  }

  if (/auth.?code/i.test(text)) return new RegistrarError('Dynadot: wrong code', 'refused', 'invalid_auth_code');

  if (/not available|already registered|unavailable/i.test(text)) {
    return new RegistrarError('Dynadot: domain taken', 'refused', 'unavailable');
  }

  if (/already.*renew|year.*(match|incorrect|invalid)/i.test(text)) {
    return new RegistrarError('Dynadot: already renewed', 'refused', 'already_renewed');
  }

  if (/\block/i.test(text)) return new RegistrarError('Dynadot: domain locked', 'refused', 'locked');

  if (status === 404 || /not found|does not (exist|belong)|not in your account/i.test(text)) {
    return new RegistrarError('Dynadot: not found', 'refused', 'not_found');
  }

  if (/contact|phone|address|zip/i.test(text)) {
    return new RegistrarError('Dynadot: contact refused', 'refused', 'invalid_contact');
  }

  return new RegistrarError(`Dynadot: refused (${status})`, 'refused', 'rejected');
}

export function toDomain(info: DynadotDomainInfo): RegistrarDomain {
  const expiresAt = toDate(info.expiration_date);
  const status = (info.status ?? '').toLowerCase();

  return {
    name: info.domain_name.toLowerCase(),
    status: /transferaway|moved|deleted by|tag released/.test(status)
      ? 'transferred_away'
      : /grace|redemption/.test(status)
        ? 'redemption'
        : expiresAt && expiresAt.getTime() < Date.now()
          ? 'expired'
          : 'active',
    expiresAt,
    autoRenew: /^auto/i.test(info.renew_option ?? ''),
    locked: isYes(info.locked),
    privacy: /full|partial/i.test(info.privacy ?? ''),
    ownerVerificationPending: isYes(info.registrant_unverified),
  };
}

export function toContacts(contacts: RegistrarContacts): Record<string, unknown> {
  return {
    registrant_contact: toContact(contacts.owner),
    admin_contact: toContact(contacts.admin ?? contacts.owner),
    tech_contact: toContact(contacts.tech ?? contacts.owner),
    billing_contact: toContact(contacts.billing ?? contacts.owner),
  };
}

export function toContact(contact: RegistrarContact): Record<string, string> {
  const phone = splitPhone(contact.phone);

  return {
    organization: contact.organization?.trim() ?? '',
    name: `${contact.firstName} ${contact.lastName}`,
    email: contact.email,
    phone_cc: phone.countryCode,
    phone_number: phone.number,
    address1: contact.street,
    city: contact.city,
    state: contact.state?.trim() || contact.city,
    zip: contact.postalCode,
    country: contact.countryCode,
  };
}

export function asList<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function isYes(value: unknown): boolean {
  return value === true || /^yes$/i.test(String(value ?? ''));
}

/** Milliseconds; 0 stands for none. */
export function toDate(value: unknown): Date | null {
  const time = Number(value);

  return Number.isFinite(time) && time > 0 ? new Date(time) : null;
}

/** `SHA-256 (2)` or `2`. */
export function numberInParentheses(value: unknown): number {
  return Number(/\((\d+)\)/.exec(String(value))?.[1] ?? value);
}
