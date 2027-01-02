import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';

export function mapCustomerProfileToSearchDocument(
  profile: CustomerProfileEntity,
  tenantId: string,
): TenantSearchDocument {
  return toSearchDocument(
    'customer-profiles',
    { id: profile.id, tenantId },
    {
      customerNumber: profile.customerNumber,
      firstName: profile.firstName,
      lastName: profile.lastName,
      company: profile.company,
      email: profile.email,
      city: profile.city,
      country: profile.country,
      vatId: profile.vatId,
      userId: profile.userId,
      phone: profile.phone,
      // Intentionally omit stripeCustomerId, customData, payment method ids
    },
  );
}
