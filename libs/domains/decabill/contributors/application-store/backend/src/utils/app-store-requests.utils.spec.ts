import { UserRole } from '@forepath/shared/backend/util-access';

import {
  adminActor,
  assertAppName,
  assertUuid,
  assertVersion,
  customerActor,
  templateQuery,
} from './app-store-requests.utils';

const ID = '00000000-0000-4000-8000-000000000001';
const request = (role: UserRole) => ({ user: { id: 'person', roles: [role] } }) as never;

describe('requests of the Application Store', () => {
  it('know who asks', () => {
    expect(customerActor(request(UserRole.USER))).toEqual({ userId: 'person', actorUserId: 'person' });
    expect(adminActor(request(UserRole.ADMIN))).toEqual({ asAdmin: true, actorUserId: 'person' });
    expect(() => customerActor()).toThrow('User not authenticated');
    expect(() => adminActor(request(UserRole.USER))).toThrow();
  });

  it('accept only valid names, versions and ids', () => {
    expect(assertAppName('shop')).toBe('shop');
    expect(assertVersion('1.2.3-beta.1')).toBe('1.2.3-beta.1');
    expect(assertUuid(ID)).toBe(ID);
    expect(() => assertAppName('../shop')).toThrow('Invalid application name');
    expect(() => assertVersion('latest')).toThrow('Invalid version');
    expect(() => assertUuid('1')).toThrow('Invalid id');
  });

  it('ask for a template only when it is named completely', () => {
    expect(templateQuery(ID, 'shop', '1.0.0')).toEqual({ repositoryId: ID, app: 'shop', version: '1.0.0' });
    expect(templateQuery(ID, 'shop')).toBeUndefined();
  });
});
