import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { UsersApi } from './users-api.types';

export const USERS = areaToken<UsersApi>('decabill', 'users');
