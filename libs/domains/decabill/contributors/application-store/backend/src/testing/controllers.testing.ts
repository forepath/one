/// <reference types="jest" />
import { UserRole } from '@forepath/shared/backend/util-access';

export const REQUEST_AS_ADMIN = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
export const REQUEST_AS_CUSTOMER = { user: { id: 'person', roles: [UserRole.USER] } } as never;
export const ACTOR_AS_ADMIN = { asAdmin: true, actorUserId: 'person' };
export const ACTOR_AS_CUSTOMER = { userId: 'person', actorUserId: 'person' };

/** A service that answers every call with the name of the method. */
export const serviceMock = <K extends string>(...methods: K[]): Record<K, jest.Mock> =>
  Object.fromEntries(methods.map((method) => [method, jest.fn(async () => method)])) as never;
