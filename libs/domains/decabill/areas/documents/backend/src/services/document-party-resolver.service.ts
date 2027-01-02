import {
  DOCUMENT_MAX_PARTIES,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '@decabill/documents-api';
import { CUSTOMERS, type CustomersApi, EMPLOYEES, type EmployeesApi } from '@decabill/profiles-api';
import { USERS, type UsersApi } from '@forepath/decabill/backend/util-contributor-host';
import { UserRole } from '@forepath/shared/backend/util-access';
import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { AddressSource, DocumentPartyInput } from '../types/document-parties.types';

function clean(value: string | null | undefined, max = 200): string | null {
  const trimmed = value?.trim();

  return trimmed ? trimmed.slice(0, max) : null;
}

function personName(profile: { firstName?: string | null; lastName?: string | null } | null): string | null {
  return clean([profile?.firstName, profile?.lastName].filter((part) => part?.trim()).join(' '));
}

function addressLines(source: AddressSource | null, language: OutputLanguage): string[] | null {
  if (!source) return null;

  const lines = [
    clean(source.addressLine1),
    clean(source.addressLine2),
    clean([source.postalCode, source.city].filter((part) => part?.trim()).join(' ')),
    source.country ? clean(outputFormatter(language).country(source.country)) : null,
  ].filter((line): line is string => Boolean(line));

  return lines.length ? lines : null;
}

function typedLines(lines: string[] | undefined): string[] | null {
  const kept = (lines ?? []).map((line) => clean(line)).filter((line): line is string => Boolean(line));

  return kept.length ? kept : null;
}

/**
 * Turns party input into party rows: employees are admin / manager accounts of the tenant (name and address from the
 * employee profile), customers are accounts with a customer profile (name, company, address, contact email from the
 * profile), external parties are typed. Unknown or foreign accounts answer 400 without telling which case applied.
 */
@Injectable()
export class DocumentPartyResolverService {
  constructor(
    @Inject(USERS) private readonly users: UsersApi,
    @Inject(CUSTOMERS) private readonly customerProfiles: CustomersApi,
    @Inject(EMPLOYEES) private readonly employeeProfiles: EmployeesApi,
  ) {}

  async resolveAll(
    inputs: DocumentPartyInput[],
    language: OutputLanguage,
  ): Promise<Array<Partial<DocumentPartyEntity>>> {
    if (inputs.length > DOCUMENT_MAX_PARTIES) {
      throw new BadRequestException(`A document can have at most ${DOCUMENT_MAX_PARTIES} parties`);
    }

    const resolved: Array<Partial<DocumentPartyEntity>> = [];

    for (const [index, input] of inputs.entries()) {
      resolved.push(await this.resolve(input, language, `party ${index + 1}`));
    }

    return resolved;
  }

  async resolve(
    input: DocumentPartyInput,
    language: OutputLanguage,
    where = 'party',
  ): Promise<Partial<DocumentPartyEntity>> {
    const action = input.action ?? DocumentPartyAction.SIGN;
    const base: Partial<DocumentPartyEntity> = {
      kind: input.kind,
      action,
      roleKey: action === DocumentPartyAction.CC ? null : (input.roleKey ?? null),
      signingOrder: input.signingOrder ?? 1,
      status: DocumentPartyStatus.PENDING,
      externalSignerId: null,
    };

    if (action === DocumentPartyAction.CC && input.roleKey) {
      throw new BadRequestException(`${where}: copy recipients have no role`);
    }

    switch (input.kind) {
      case DocumentPartyKind.EMPLOYEE: {
        const user = input.userId ? await this.users.findByIdForTenant(input.userId) : null;

        if (!user || (user.role !== UserRole.ADMIN && user.role !== UserRole.MANAGER)) {
          throw new BadRequestException(`${where}: employees must be admin or manager accounts of this tenant`);
        }

        const profile = await this.employeeProfiles.findByUserId(user.id);

        return {
          ...base,
          userId: user.id,
          name: personName(profile) ?? clean(input.name) ?? user.email,
          email: user.email,
          company: clean(input.company),
          addressLines: addressLines(profile, language) ?? typedLines(input.addressLines),
        };
      }

      case DocumentPartyKind.CUSTOMER: {
        const user = input.userId ? await this.users.findByIdForTenant(input.userId) : null;
        const profile = user ? await this.customerProfiles.findByUserId(user.id) : null;

        if (!user || !profile) {
          throw new BadRequestException(`${where}: customers must be accounts with a customer profile of this tenant`);
        }

        return {
          ...base,
          userId: user.id,
          name: personName(profile) ?? clean(profile.company) ?? clean(input.name) ?? user.email,
          email: clean(profile.email, 255) ?? user.email,
          company: clean(profile.company),
          addressLines: addressLines(profile, language) ?? typedLines(input.addressLines),
        };
      }

      case DocumentPartyKind.EXTERNAL: {
        const name = clean(input.name);
        const email = clean(input.email, 255)?.toLowerCase();

        if (input.userId) throw new BadRequestException(`${where}: external parties have no account`);

        if (!name || !email) throw new BadRequestException(`${where}: external parties need a name and an email`);

        return {
          ...base,
          userId: null,
          name,
          email,
          company: clean(input.company),
          addressLines: typedLines(input.addressLines),
        };
      }

      default:
        throw new BadRequestException(`${where}: unknown kind`);
    }
  }
}
