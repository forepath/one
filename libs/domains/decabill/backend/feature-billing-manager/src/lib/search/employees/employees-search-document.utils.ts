import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { EmployeeProfileEntity } from '../../entities/employee-profile.entity';

export function mapEmployeeProfileToSearchDocument(profile: EmployeeProfileEntity): TenantSearchDocument {
  return toSearchDocument('employee-profiles', profile, {
    employeeNumber: profile.employeeNumber,
    firstName: profile.firstName,
    lastName: profile.lastName,
    email: profile.email,
    city: profile.city,
    country: profile.country,
    userId: profile.userId,
    phone: profile.phone,
    // Intentionally omit customData and the postal address lines
  });
}
