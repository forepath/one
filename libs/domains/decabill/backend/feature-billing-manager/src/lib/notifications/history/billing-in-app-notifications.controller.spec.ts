import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { REQUIRE_SCOPES_KEY, USERS_ROLES_KEY } from '@forepath/identity/backend';
import { runWithTenantId, type InAppNotificationStoreService } from '@forepath/shared/backend';
import { ArgumentMetadata, BadRequestException, ForbiddenException, ValidationPipe } from '@nestjs/common';

import { BillingInAppNotificationsController } from './billing-in-app-notifications.controller';
import { ListInAppNotificationsQueryDto, MarkInAppNotificationsReadDto } from './billing-in-app-notifications.dto';

const ID = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';

function createStore() {
  return {
    list: jest.fn().mockResolvedValue({ items: [], unreadCount: 3, nextBefore: null }),
    markRead: jest.fn().mockResolvedValue(undefined),
    remove: jest.fn().mockResolvedValue(undefined),
    clear: jest.fn().mockResolvedValue(undefined),
  };
}

function customer(): RequestWithUser {
  return { user: { id: USER, roles: ['user'], amr: ['pwd'] } } as RequestWithUser;
}

const apiKey = { apiKeyAuthenticated: true } as RequestWithUser;
const anonymous = {} as RequestWithUser;

describe('BillingInAppNotificationsController', () => {
  let store: ReturnType<typeof createStore>;
  let controller: BillingInAppNotificationsController;

  beforeEach(() => {
    store = createStore();
    controller = new BillingInAppNotificationsController(store as unknown as InAppNotificationStoreService);
  });

  describe('metadata', () => {
    const proto = BillingInAppNotificationsController.prototype;

    it('requires notifications:read for listing and notifications:write for changes', () => {
      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, proto.list)).toEqual(['notifications:read']);
      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, BillingInAppNotificationsController)).toEqual([
        'notifications:write',
      ]);

      for (const handler of [proto.markRead, proto.remove, proto.clear]) {
        expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toBeUndefined();
      }
    });

    it('is open to every role (customers have a history too)', () => {
      expect(Reflect.getMetadata(USERS_ROLES_KEY, BillingInAppNotificationsController)).toBeUndefined();

      for (const handler of [proto.list, proto.markRead, proto.remove, proto.clear]) {
        expect(Reflect.getMetadata(USERS_ROLES_KEY, handler)).toBeUndefined();
      }
    });
  });

  describe('delegation to the store (tenant scope, own user)', () => {
    it('lists the page of the caller', async () => {
      const page = await runWithTenantId('tenant-a', () =>
        controller.list({ limit: 50, before: '2026-12-20T10:00:00.000Z' }, customer()),
      );

      expect(page).toEqual({ items: [], unreadCount: 3, nextBefore: null });
      expect(store.list).toHaveBeenCalledWith('tenant-a', USER, { limit: 50, before: '2026-12-20T10:00:00.000Z' });
    });

    it('lists with defaults', async () => {
      await runWithTenantId('tenant-a', () => controller.list({}, customer()));

      expect(store.list).toHaveBeenCalledWith('tenant-a', USER, { limit: undefined, before: null });
    });

    it('marks ids as read', async () => {
      await runWithTenantId('tenant-a', () => controller.markRead({ ids: [ID] }, customer()));

      expect(store.markRead).toHaveBeenCalledWith('tenant-a', USER, { ids: [ID] });
    });

    it('marks everything as read with all: true (ids are ignored)', async () => {
      await runWithTenantId('tenant-a', () => controller.markRead({ all: true, ids: [ID] }, customer()));

      expect(store.markRead).toHaveBeenCalledWith('tenant-a', USER, { all: true });
    });

    it('treats an empty body as no ids', async () => {
      await runWithTenantId('tenant-a', () => controller.markRead({}, customer()));

      expect(store.markRead).toHaveBeenCalledWith('tenant-a', USER, { ids: [] });
    });

    it('removes one notification', async () => {
      await runWithTenantId('tenant-a', () => controller.remove(ID, customer()));

      expect(store.remove).toHaveBeenCalledWith('tenant-a', USER, [ID]);
    });

    it('clears the history', async () => {
      await runWithTenantId('tenant-a', () => controller.clear(customer()));

      expect(store.clear).toHaveBeenCalledWith('tenant-a', USER);
    });
  });

  describe('callers without an account', () => {
    it.each([
      ['the static API key', apiKey],
      ['a request without user', anonymous],
    ])('rejects %s with 403 on every route', async (_label, req) => {
      await expect(controller.list({}, req)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(controller.markRead({ all: true }, req)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(controller.remove(ID, req)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(controller.clear(req)).rejects.toBeInstanceOf(ForbiddenException);
      expect(store.list).not.toHaveBeenCalled();
      expect(store.markRead).not.toHaveBeenCalled();
      expect(store.remove).not.toHaveBeenCalled();
      expect(store.clear).not.toHaveBeenCalled();
    });
  });
});

describe('in-app notification DTOs', () => {
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const query: ArgumentMetadata = { type: 'query', metatype: ListInAppNotificationsQueryDto };
  const body: ArgumentMetadata = { type: 'body', metatype: MarkInAppNotificationsReadDto };

  it('accepts and converts a valid list query', async () => {
    await expect(pipe.transform({ limit: '25', before: '2026-12-20T10:00:00.000Z' }, query)).resolves.toEqual(
      expect.objectContaining({ limit: 25, before: '2026-12-20T10:00:00.000Z' }),
    );
    await expect(pipe.transform({}, query)).resolves.toBeInstanceOf(ListInAppNotificationsQueryDto);
  });

  it.each([{ limit: '0' }, { limit: '201' }, { limit: 'abc' }, { limit: '1.5' }, { before: 'yesterday' }, { x: '1' }])(
    'rejects the list query %j',
    async (value) => {
      await expect(pipe.transform(value, query)).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('accepts ids or all', async () => {
    await expect(pipe.transform({ ids: [ID] }, body)).resolves.toEqual(expect.objectContaining({ ids: [ID] }));
    await expect(pipe.transform({ all: true }, body)).resolves.toEqual(expect.objectContaining({ all: true }));
  });

  it.each([
    { ids: ['not-a-uuid'] },
    { ids: ID },
    { ids: Array.from({ length: 501 }, () => ID) },
    { all: 'yes' },
    { all: true, userId: USER },
  ])('rejects the read body %#', async (value) => {
    await expect(pipe.transform(value, body)).rejects.toBeInstanceOf(BadRequestException);
  });
});
