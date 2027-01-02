import { type HostQuickSearchSource, ofTenant } from '@forepath/decabill/backend/util-contributor-host';
import { UserEntity } from '@forepath/identity/backend';

import { CustomerProfileEntity } from '../../entities/customer-profile.entity';

export const userQuickSearchSources = (): HostQuickSearchSource[] => [
  {
    type: 'users',
    area: 'admin',
    scopes: ['users:admin'],
    scoped: (context) =>
      ofTenant(
        UserEntity,
        'account',
      )(context).leftJoin(CustomerProfileEntity, 'profile', 'profile.user_id = account.id'),
    select: { id: 'account.id', title: 'account.email', subtitle: 'profile.customer_number', parentId: 'profile.id' },
    related: { scope: 'customer_profile:admin', fields: ['subtitle', 'parentId'] },
    columns: ['account.email'],
    orderBy: 'account.created_at',
    index: { entityType: 'users', idColumn: 'account.id', fields: ['email'] },
  },
];
