import type {
  RegistrarContact,
  RegistrarContactField,
  RegistrarContacts,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, NotFoundException } from '@nestjs/common';

import { MAX_DOMAIN_CONTACTS_PER_CUSTOMER } from '../constants/domain-manager.constants';
import type { DomainContactInputDto, DomainContactView } from '../dto/domain-manager.dto';
import type { DomainContactEntity } from '../entities/domain-contact.entity';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainContactsRepository } from '../repositories/domain-contacts.repository';
import { DomainsRepository } from '../repositories/domains.repository';
import { domainBadRequest, domainConflict } from '../utils/domain-errors.utils';

/** Contacts of customers. They can be prepared before the first order. */
@Injectable()
export class DomainContactsService {
  constructor(
    private readonly contacts: DomainContactsRepository,
    private readonly domains: DomainsRepository,
  ) {}

  async list(userId?: string): Promise<DomainContactView[]> {
    const rows = userId ? await this.contacts.findByUser(userId) : await this.contacts.findAll();

    return await Promise.all(rows.map((row) => this.toView(row)));
  }

  async get(userId: string, id: string): Promise<DomainContactView> {
    return await this.toView(await this.requireOwned(userId, id));
  }

  async create(userId: string, dto: DomainContactInputDto): Promise<DomainContactView> {
    if ((await this.contacts.count(userId)) >= MAX_DOMAIN_CONTACTS_PER_CUSTOMER) {
      throw domainBadRequest('contactIncomplete', `At most ${MAX_DOMAIN_CONTACTS_PER_CUSTOMER} contacts are possible`);
    }

    const data = toContactData(dto);

    return await this.toView(await this.contacts.create({ userId, label: labelOf(dto, data), data }));
  }

  /** Changes the stored data; domains get it when the contact is applied to them (owner changes need consent). */
  async update(userId: string, id: string, dto: DomainContactInputDto): Promise<DomainContactView> {
    const contact = await this.requireOwned(userId, id);

    contact.data = toContactData(dto);
    contact.label = labelOf(dto, contact.data);

    return await this.toView(await this.contacts.save(contact));
  }

  async delete(userId: string, id: string): Promise<void> {
    const contact = await this.requireOwned(userId, id);

    if ((await this.domains.countByContact(contact.id)) > 0) {
      throw domainConflict('contactInUse', 'This contact is used by a domain');
    }

    await this.contacts.delete(contact.id);
  }

  async requireOwned(userId: string, id: string): Promise<DomainContactEntity> {
    const contact = await this.contacts.findOwned(id, userId);

    if (!contact) throw new NotFoundException(`Contact ${id} not found`);

    return contact;
  }

  /** Refuses contacts of others and contacts without a field the TLD needs. */
  async assertUsable(userId: string, ids: Array<string | null>, fields: readonly RegistrarContactField[]) {
    for (const id of new Set(ids.filter((entry): entry is string => !!entry))) {
      const contact = await this.requireOwned(userId, id);
      const missing = fields.filter((field) => field.required && !contact.data.extra?.[field.key]?.trim());

      if (missing.length > 0) {
        throw domainBadRequest('contactIncomplete', `The contact ${contact.label} is incomplete for this domain`, {
          contactId: contact.id,
          fields: missing.map((field) => ({ key: field.key, label: field.label })),
        });
      }
    }
  }

  /** The contacts of a domain for the registrar; roles without an own contact use the owner. */
  async forRegistrar(
    domain: Pick<DomainEntity, 'ownerContactId' | 'adminContactId' | 'techContactId' | 'billingContactId'>,
  ): Promise<RegistrarContacts | null> {
    const ids = [domain.ownerContactId, domain.adminContactId, domain.techContactId, domain.billingContactId];
    const rows = new Map(
      (await this.contacts.findByIds([...new Set(ids.filter((id): id is string => !!id))])).map((row) => [row.id, row]),
    );
    const owner = domain.ownerContactId ? rows.get(domain.ownerContactId) : undefined;

    if (!owner) return null;

    const role = (id: string | null) => (id ? (rows.get(id)?.data ?? owner.data) : owner.data);

    return {
      owner: owner.data,
      admin: role(domain.adminContactId),
      tech: role(domain.techContactId),
      billing: role(domain.billingContactId),
    };
  }

  private async toView(contact: DomainContactEntity): Promise<DomainContactView> {
    const { data } = contact;

    return {
      id: contact.id,
      userId: contact.userId,
      label: contact.label,
      type: data.type,
      organization: data.organization ?? null,
      firstName: data.firstName,
      lastName: data.lastName,
      street: data.street,
      postalCode: data.postalCode,
      city: data.city,
      state: data.state ?? null,
      countryCode: data.countryCode,
      phone: data.phone,
      email: data.email,
      extra: { ...(data.extra ?? {}) },
      domainCount: await this.domains.countByContact(contact.id),
      createdAt: contact.createdAt.toISOString(),
    };
  }
}

function toContactData(dto: DomainContactInputDto): RegistrarContact {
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

function labelOf(dto: DomainContactInputDto, data: RegistrarContact): string {
  return (dto.label?.trim() || data.organization || `${data.firstName} ${data.lastName}`).slice(0, 100);
}
