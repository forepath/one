import {
  type RegistrarContact,
  type RegistrarContacts,
  type RegistrarDomain,
  type RegistrarDomainStatus,
  RegistrarError,
} from '@forepath/decabill/backend/util-contributor-host';

import type { CfRegistration, CfWorkflow } from '../types/cloudflare-registrar.types';

/** The text of the registrar is only matched, never passed on: it may repeat contact data. */
export function refusal(status: number, errors: { message?: string }[]): RegistrarError {
  const text = errors.map(({ message }) => message ?? '').join(' ');

  if (status === 401 || status === 403) {
    return new RegistrarError(
      'Cloudflare Registrar: access denied',
      'refused',
      /\bip\b/i.test(text) ? 'ip_not_allowed' : 'credentials_rejected',
    );
  }

  if (status === 404) return new RegistrarError('Cloudflare Registrar: not found', 'refused', 'not_found');

  if (/payment|billing|card/i.test(text)) {
    return new RegistrarError('Cloudflare Registrar: payment failed', 'refused', 'insufficient_balance');
  }

  if (/auth.?code/i.test(text)) {
    return new RegistrarError('Cloudflare Registrar: wrong transfer code', 'refused', 'invalid_auth_code');
  }

  if (/unavailable|not available|already registered/i.test(text)) {
    return new RegistrarError('Cloudflare Registrar: domain taken', 'refused', 'unavailable');
  }

  if (/contact|phone|postal|address|email/i.test(text)) {
    return new RegistrarError('Cloudflare Registrar: contact refused', 'refused', 'invalid_contact');
  }

  return new RegistrarError(`Cloudflare Registrar: refused (${status})`, 'refused', 'rejected');
}

export function workflowFailure(workflow: CfWorkflow): RegistrarError {
  return refusal(400, [{ message: workflow.error?.code?.replace(/_/g, ' ') }]);
}

const STATUS: Readonly<Record<string, RegistrarDomainStatus>> = {
  active: 'active',
  suspended: 'active',
  registration_pending: 'pending_registration',
  transfer_pending: 'pending_transfer_in',
  expired: 'expired',
  redemption_period: 'redemption',
  pending_delete: 'redemption',
};

export function toDomain(registration: CfRegistration): RegistrarDomain {
  const expiresAt = registration.expires_at ? new Date(registration.expires_at) : null;

  return {
    name: registration.domain_name.toLowerCase(),
    status: STATUS[registration.status ?? ''] ?? 'active',
    expiresAt: expiresAt && expiresAt.getTime() > 0 ? expiresAt : null,
    autoRenew: registration.auto_renew === true,
    locked: registration.locked === true,
    privacy: registration.privacy_mode === 'redaction',
  };
}

export function toContacts(contacts: RegistrarContacts): Record<string, unknown> {
  return {
    registrant: toContact(contacts.owner),
    administrator: toContact(contacts.admin ?? contacts.owner),
    technical: toContact(contacts.tech ?? contacts.owner),
    billing: toContact(contacts.billing ?? contacts.owner),
  };
}

export function toContact(contact: RegistrarContact): Record<string, unknown> {
  // +CC.NNN is the format of the registries; the API takes E.164 as well.
  return {
    email: contact.email,
    phone: contact.phone,
    postal_info: {
      name: ascii(`${contact.firstName} ${contact.lastName}`),
      ...(contact.organization ? { organization: ascii(contact.organization) } : {}),
      address: {
        street: ascii(contact.street),
        city: ascii(contact.city),
        state: ascii(contact.state?.trim() || contact.city),
        postal_code: ascii(contact.postalCode),
        country_code: contact.countryCode,
      },
    },
  };
}

const LETTERS: Readonly<Record<string, string>> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  Ä: 'Ae',
  Ö: 'Oe',
  Ü: 'Ue',
  ß: 'ss',
  æ: 'ae',
  Æ: 'Ae',
  ø: 'o',
  Ø: 'O',
  ł: 'l',
  Ł: 'L',
};

// prettier-ignore

/** Cloudflare takes ASCII only; letters without a common spelling are refused instead of being dropped. */
export function ascii(value: string): string {
  const result = value
    .normalize('NFC')
    .replace(/[^\x20-\x7e]/g, (letter) => LETTERS[letter] ?? letter.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));

  if (/[^\x20-\x7e]/.test(result)) {
    throw new RegistrarError('Cloudflare Registrar: letters not supported', 'refused', 'invalid_contact');
  }

  return result;
}
