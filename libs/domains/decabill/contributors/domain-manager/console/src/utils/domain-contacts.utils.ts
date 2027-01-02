import type { DomainContact, DomainContactInput } from '../types/domain-manager.types';
import type { DomainCustomerProfile } from '../types/domain-order.types';

export function domainContactName(contact: Pick<DomainContact, 'organization' | 'firstName' | 'lastName'>): string {
  const person = `${contact.firstName} ${contact.lastName}`.trim();

  return contact.organization ? `${contact.organization} (${person})` : person;
}

export function createDomainContactForm(countryCode = 'DE'): DomainContactInput {
  return {
    type: 'person',
    organization: '',
    firstName: '',
    lastName: '',
    street: '',
    postalCode: '',
    city: '',
    state: '',
    countryCode,
    phone: '',
    email: '',
    extra: {},
  };
}

/** `+49 (30) 123-456` to the international format registries ask for. */
export function normalizeDomainPhone(value: string): string {
  const compact = value.replace(/[\s()/.-]/g, '');

  return compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
}

export function isDomainPhone(value: string): boolean {
  return /^\+[1-9]\d{5,14}$/.test(normalizeDomainPhone(value));
}

export function isDomainContactValid(contact: DomainContactInput): boolean {
  const filled = [contact.firstName, contact.lastName, contact.street, contact.postalCode, contact.city];

  return (
    filled.every((value) => !!value?.trim()) &&
    /^[A-Za-z]{2}$/.test(contact.countryCode) &&
    isDomainPhone(contact.phone) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim()) &&
    (contact.type === 'person' || !!contact.organization?.trim())
  );
}

/** The form for a stored contact. */
export function toDomainContactForm(contact: DomainContact): DomainContactInput {
  return {
    label: contact.label,
    type: contact.type,
    organization: contact.organization ?? '',
    firstName: contact.firstName,
    lastName: contact.lastName,
    street: contact.street,
    postalCode: contact.postalCode,
    city: contact.city,
    state: contact.state ?? '',
    countryCode: contact.countryCode,
    phone: contact.phone,
    email: contact.email,
    extra: { ...contact.extra },
  };
}

/** The form with the customer's own details. */
export function prefillDomainContact(form: DomainContactInput, profile: DomainCustomerProfile): DomainContactInput {
  return {
    ...form,
    type: profile.company ? 'organization' : 'person',
    organization: profile.company ?? '',
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    street: [profile.addressLine1, profile.addressLine2].filter(Boolean).join(', '),
    postalCode: profile.postalCode ?? '',
    city: profile.city ?? '',
    state: profile.state ?? '',
    countryCode: profile.country || form.countryCode,
    phone: profile.phone ?? '',
    email: profile.email ?? '',
  };
}

/** What is sent for a filled form. */
export function toDomainContactInput(form: DomainContactInput): DomainContactInput {
  return {
    ...form,
    label: form.label?.trim() || undefined,
    organization: form.type === 'organization' ? form.organization?.trim() || null : null,
    state: form.state?.trim() || null,
    phone: normalizeDomainPhone(form.phone),
    email: form.email.trim(),
  };
}
