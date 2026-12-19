import { UserRole, UsersRepository } from '@forepath/identity/backend';
import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { BadRequestException, Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { EmployeeProfilesRepository } from '../../repositories/employee-profiles.repository';
import {
  DOCUMENT_MAX_PARTIES,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
} from '../constants/document.constants';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentDefinition } from '../utils/document-definition.types';
import type { CollectedDocumentField } from '../utils/document-definition.validation';

/** Party input (create / update / replace). */
export interface DocumentPartyInput {
  kind: DocumentPartyKind;
  action?: DocumentPartyAction;
  roleKey?: string | null;
  userId?: string;
  name?: string;
  email?: string;
  company?: string;
  addressLines?: string[];
  signingOrder?: number;
}

type PartyLike = Pick<DocumentPartyEntity, 'roleKey' | 'action' | 'status' | 'kind'>;

interface AddressSource {
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
}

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

/** Active (not replaced) parties. */
export function activeParties<T extends PartyLike>(parties: T[]): T[] {
  return parties.filter((party) => party.status !== DocumentPartyStatus.REPLACED);
}

/**
 * Party rules checked on every save: signers have a known role and each role has at most one signer; copy recipients
 * have no role.
 */
export function partyRuleErrors(definition: DocumentDefinition, parties: PartyLike[]): string[] {
  const errors: string[] = [];
  const roles = new Set((definition?.roles ?? []).map((role) => role.key));
  const taken = new Set<string>();
  const active = activeParties(parties);

  if (active.length > DOCUMENT_MAX_PARTIES) {
    errors.push(`at most ${DOCUMENT_MAX_PARTIES} parties`);
  }

  active.forEach((party, index) => {
    const where = `party ${index + 1}`;

    if (party.action === DocumentPartyAction.CC) {
      if (party.roleKey) errors.push(`${where}: copy recipients have no role`);

      return;
    }

    if (!party.roleKey) errors.push(`${where}: a signer needs a role`);
    else if (!roles.has(party.roleKey)) errors.push(`${where}: unknown role "${party.roleKey}"`);
    else if (taken.has(party.roleKey)) errors.push(`${where}: role "${party.roleKey}" already has a signer`);
    else taken.add(party.roleKey);
  });

  return errors;
}

/**
 * Additional rules for sending: at least one signer, every role with fields has exactly one signer and every signer
 * has at least one field to fill.
 */
export function partySendErrors(fields: CollectedDocumentField[], parties: PartyLike[]): string[] {
  const errors: string[] = [];
  const signers = activeParties(parties).filter((party) => party.action === DocumentPartyAction.SIGN);
  const fieldRoles = new Set(fields.map((field) => field.role));
  const signerRoles = signers.map((party) => party.roleKey).filter((role): role is string => Boolean(role));

  if (!signers.length) errors.push('at least one signer is required');

  for (const role of fieldRoles) {
    const count = signerRoles.filter((key) => key === role).length;

    if (count !== 1) errors.push(`role "${role}" needs exactly one signer (has ${count})`);
  }

  for (const role of new Set(signerRoles)) {
    if (!fieldRoles.has(role)) errors.push(`role "${role}" has no field to sign`);
  }

  return errors;
}

/**
 * Turns party input into party rows: employees are admin / manager accounts of the tenant (name and address from the
 * employee profile), customers are accounts with a customer profile (name, company, address, contact email from the
 * profile), external parties are typed. Unknown or foreign accounts answer 400 without telling which case applied.
 */
@Injectable()
export class DocumentPartyResolver {
  constructor(
    private readonly users: UsersRepository,
    private readonly customerProfiles: CustomerProfilesRepository,
    private readonly employeeProfiles: EmployeeProfilesRepository,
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
