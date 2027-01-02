import { companyOrPerson, from, type HostQuickSearchSource } from '@forepath/decabill/backend/util-contributor-host';
import { applyUserTenantFilter } from '@forepath/decabill/backend/util-tenant-query';

import { CustomerProfileEntity } from '../../entities/customer-profile.entity';

export const customerQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'customer-profiles',
    area: 'admin',
    scopes: ['customer_profile:admin'],
    scoped: (context) => {
      const qb = from(context, CustomerProfileEntity, 'profile').innerJoin(
        'users',
        'user',
        'user.id = profile.user_id',
      );

      return applyUserTenantFilter(qb, 'user');
    },
    select: {
      id: 'profile.id',
      title: `COALESCE(${companyOrPerson('profile')}, profile.customer_number)`,
      subtitle: 'profile.customer_number',
      number: 'profile.customer_number',
    },
    columns: [
      'profile.customer_number',
      'profile.company',
      'profile.first_name',
      'profile.last_name',
      'profile.email',
      'user.email',
    ],
    orderBy: 'profile.updated_at',
    index: {
      entityType: 'customer-profiles',
      idColumn: 'profile.id',
      fields: ['customerNumber', 'firstName', 'lastName', 'company', 'email', 'city', 'vatId'],
    },
  },
];
