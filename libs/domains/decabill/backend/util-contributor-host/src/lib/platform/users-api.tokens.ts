import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { UserConfirmationApi, UsersApi } from './users-api.types';

export const USERS = areaToken<UsersApi>('decabill', 'users');
export const USER_CONFIRMATION = areaToken<UserConfirmationApi>('decabill', 'user-confirmation');
