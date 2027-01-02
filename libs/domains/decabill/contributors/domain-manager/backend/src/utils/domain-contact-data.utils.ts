import type { RegistrarContact } from '@forepath/decabill/backend/util-contributor-host';

import type { DomainContactInputDto } from '../dto/domain-manager.dto';

import { domainBadRequest } from './domain-errors.utils';

export function toContactData(dto: DomainContactInputDto): RegistrarContact {
  if (dto.type === 'organization' && !dto.organization?.trim()) {
    throw domainBadRequest('contactIncomplete', 'The name of the organization is required');
  }

  const extra = Object.entries(dto.extra ?? {}).filter(
    ([key, value]) => /^[\w.-]{1,64}$/.test(key) && !['__proto__', 'constructor', 'prototype'].includes(key) && value,
  );

  if (extra.some(([, value]) => typeof value !== 'string' || value.length > 255) || extra.length > 40) {
    throw domainBadRequest('contactIncomplete', 'The additional fields are not valid');
  }

  return {
    type: dto.type,
    organization: dto.organization?.trim() || null,
    firstName: dto.firstName.trim(),
    lastName: dto.lastName.trim(),
    street: dto.street.trim(),
    postalCode: dto.postalCode.trim(),
    city: dto.city.trim(),
    state: dto.state?.trim() || null,
    countryCode: dto.countryCode.trim().toUpperCase(),
    phone: dto.phone.trim(),
    email: dto.email.trim(),
    extra: Object.fromEntries(extra.map(([key, value]) => [key, value.trim()])),
  };
}

export function contactLabelOf(dto: DomainContactInputDto, data: RegistrarContact): string {
  return (dto.label?.trim() || data.organization || `${data.firstName} ${data.lastName}`).slice(0, 100);
}
