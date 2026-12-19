import { Injectable } from '@nestjs/common';

import type { EmployeeProfileResponseDto } from '../dto/employee-profile.dto';
import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';

const REQUIRED_EMPLOYEE_PROFILE_FIELDS: (keyof EmployeeProfileEntity)[] = [
  'firstName',
  'lastName',
  'email',
  'addressLine1',
  'postalCode',
  'city',
  'country',
];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** Display name of an employee profile (`First Last`), or null when neither name is set. */
export function employeeProfileDisplayName(
  profile: Pick<EmployeeProfileEntity, 'firstName' | 'lastName'> | null | undefined,
): string | null {
  if (!profile) {
    return null;
  }

  const name = [profile.firstName, profile.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');

  return name || null;
}

/** Employee profiles of admin and manager accounts: own (read-only) view and lookups for other domains. */
@Injectable()
export class EmployeeProfilesService {
  constructor(private readonly employeeProfilesRepository: EmployeeProfilesRepository) {}

  /** All contact and address fields needed for staff documents are set. */
  isProfileComplete(profile: EmployeeProfileEntity | null): boolean {
    if (!profile) {
      return false;
    }

    return REQUIRED_EMPLOYEE_PROFILE_FIELDS.every((field) => isNonEmptyString(profile[field]));
  }

  async getByUserId(userId: string): Promise<EmployeeProfileEntity | null> {
    return await this.employeeProfilesRepository.findByUserId(userId);
  }

  async getOwn(userId: string): Promise<EmployeeProfileResponseDto | null> {
    const profile = await this.employeeProfilesRepository.findByUserId(userId);

    return profile ? this.mapResponse(profile) : null;
  }

  mapResponse(profile: EmployeeProfileEntity): EmployeeProfileResponseDto {
    return {
      id: profile.id,
      userId: profile.userId,
      employeeNumber: profile.employeeNumber,
      firstName: profile.firstName ?? null,
      lastName: profile.lastName ?? null,
      addressLine1: profile.addressLine1 ?? null,
      addressLine2: profile.addressLine2 ?? null,
      postalCode: profile.postalCode ?? null,
      city: profile.city ?? null,
      state: profile.state ?? null,
      country: profile.country ?? null,
      email: profile.email ?? null,
      phone: profile.phone ?? null,
      language: profile.language ?? null,
      isComplete: this.isProfileComplete(profile),
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }
}
