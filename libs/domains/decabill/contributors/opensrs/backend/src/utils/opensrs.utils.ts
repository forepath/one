import type {
  RegistrarContact,
  RegistrarContacts,
  RegistrarDsRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import type { OpsValue } from '../types/opensrs-xml.types';
import type { Attributes } from '../types/opensrs.types';

export function text(value: OpsValue | undefined): string {
  return typeof value === 'string' ? value : '';
}

export function list(value: OpsValue | undefined): OpsValue[] {
  return Array.isArray(value) ? value : [];
}

export function assoc(value: OpsValue | undefined): Attributes {
  return typeof value === 'object' && !Array.isArray(value) ? value : {};
}

/** `2027-05-01 12:00:00` in UTC. */
export function parseDate(value: OpsValue | undefined): Date | null {
  const raw = text(value);
  const date = raw ? new Date(`${raw.replace(' ', 'T')}${raw.length > 10 ? 'Z' : ''}`) : null;

  return date && !Number.isNaN(date.getTime()) ? date : null;
}

export function toNameserverList(names: string[]): OpsValue {
  return names.map((name, index) => ({ name, sortorder: String(index + 1) }));
}

export function toDsRecord(entry: Attributes): RegistrarDsRecord {
  return {
    keyTag: Number(text(entry['key_tag'])),
    algorithm: Number(text(entry['algorithm'])),
    digestType: Number(text(entry['digest_type'])),
    digest: text(entry['digest']).toUpperCase(),
  };
}

export function toContactSet(contacts: RegistrarContacts): Attributes {
  const convert = (contact: RegistrarContact): Attributes => ({
    first_name: contact.firstName,
    last_name: contact.lastName,
    org_name: contact.organization?.trim() || `${contact.firstName} ${contact.lastName}`,
    address1: contact.street,
    city: contact.city,
    state: contact.state?.trim() || contact.city,
    postal_code: contact.postalCode,
    country: contact.countryCode,
    phone: contact.phone,
    email: contact.email,
    lang_pref: 'EN',
  });

  return {
    owner: convert(contacts.owner),
    admin: convert(contacts.admin ?? contacts.owner),
    tech: convert(contacts.tech ?? contacts.owner),
    billing: convert(contacts.billing ?? contacts.owner),
  };
}
