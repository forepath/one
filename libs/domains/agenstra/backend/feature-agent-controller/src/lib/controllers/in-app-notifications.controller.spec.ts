import 'reflect-metadata';

import { getMissingPatScopes, type RequestWithUser } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY, type InAppNotificationStoreService } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import {
  ListInAppNotificationsQueryDto,
  MarkInAppNotificationsReadDto,
} from '../dto/in-app-notifications/in-app-notifications.dto';

import { InAppNotificationsController } from './in-app-notifications.controller';

const REQUIRE_SCOPES_KEY = 'identity.require_scopes';
const ID = '6a1f3c1e-8b2d-4c7a-9e4f-0d1b2c3d4e5f';

function request(user?: { id: string; roles?: string[]; amr?: string[]; scopes?: string[] }): RequestWithUser {
  return { user } as unknown as RequestWithUser;
}

async function errorsOf<T extends object>(cls: new () => T, plain: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain), { whitelist: true, forbidNonWhitelisted: true });

  return errors.map((error) => error.property);
}

describe('InAppNotificationsController', () => {
  let store: jest.Mocked<Pick<InAppNotificationStoreService, 'list' | 'markRead' | 'remove' | 'clear'>>;
  let controller: InAppNotificationsController;

  beforeEach(() => {
    store = {
      list: jest.fn().mockResolvedValue({ items: [], unreadCount: 2, nextBefore: null }),
      markRead: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      clear: jest.fn().mockResolvedValue(undefined),
    };
    controller = new InAppNotificationsController(store as unknown as InAppNotificationStoreService);
  });

  it('lists the signed-in user history in the instance scope', async () => {
    const page = await controller.list(request({ id: 'user-1', roles: ['user'] }), {
      limit: 20,
      before: '2026-12-20T10:00:00.000Z',
    });

    expect(page.unreadCount).toBe(2);
    expect(store.list).toHaveBeenCalledWith(INSTANCE_SCOPE_KEY, 'user-1', {
      limit: 20,
      before: '2026-12-20T10:00:00.000Z',
    });
  });

  it('passes defaults when no paging is given', async () => {
    await controller.list(request({ id: 'user-1' }), {});

    expect(store.list).toHaveBeenCalledWith(INSTANCE_SCOPE_KEY, 'user-1', { limit: undefined, before: null });
  });

  it('marks ids or all as read for the request user only', async () => {
    await controller.markRead(request({ id: 'user-2' }), { ids: [ID] });
    await controller.markRead(request({ id: 'user-2' }), { all: true });

    expect(store.markRead).toHaveBeenNthCalledWith(1, INSTANCE_SCOPE_KEY, 'user-2', { ids: [ID], all: false });
    expect(store.markRead).toHaveBeenNthCalledWith(2, INSTANCE_SCOPE_KEY, 'user-2', { ids: undefined, all: true });
  });

  it('removes one notification and clears the history', async () => {
    await controller.remove(request({ id: 'user-3' }), ID);
    await controller.clear(request({ id: 'user-3' }));

    expect(store.remove).toHaveBeenCalledWith(INSTANCE_SCOPE_KEY, 'user-3', [ID]);
    expect(store.clear).toHaveBeenCalledWith(INSTANCE_SCOPE_KEY, 'user-3');
  });

  it('serves PAT users (their own history)', async () => {
    await controller.list(request({ id: 'user-4', amr: ['pat'], scopes: ['notifications:read'] }), {});

    expect(store.list).toHaveBeenCalledWith(INSTANCE_SCOPE_KEY, 'user-4', expect.anything());
  });

  it('rejects the static credential and requests without a user', async () => {
    const apiKey = { apiKeyAuthenticated: true } as unknown as RequestWithUser;

    await expect(controller.list(apiKey, {})).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.clear(apiKey)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.markRead(request(undefined), { all: true })).rejects.toBeInstanceOf(ForbiddenException);
    expect(store.list).not.toHaveBeenCalled();
    expect(store.clear).not.toHaveBeenCalled();
    expect(store.markRead).not.toHaveBeenCalled();
  });

  it('requires notifications:read to list and notifications:write to change', () => {
    const scopes = (method: keyof InAppNotificationsController): string[] =>
      Reflect.getMetadata(REQUIRE_SCOPES_KEY, InAppNotificationsController.prototype[method]);

    expect(scopes('list')).toEqual(['notifications:read']);
    expect(scopes('markRead')).toEqual(['notifications:write']);
    expect(scopes('remove')).toEqual(['notifications:write']);
    expect(scopes('clear')).toEqual(['notifications:write']);
    expect(getMissingPatScopes(['notifications:read'], ['notifications:write'])).toEqual(['notifications:write']);
    expect(getMissingPatScopes(['notifications:write'], ['notifications:read'])).toEqual([]);
  });

  describe('DTO validation', () => {
    it('accepts valid list queries and rejects bad paging', async () => {
      expect(await errorsOf(ListInAppNotificationsQueryDto, {})).toEqual([]);
      expect(await errorsOf(ListInAppNotificationsQueryDto, { limit: '50', before: '2026-12-20T10:00:00Z' })).toEqual(
        [],
      );
      expect(await errorsOf(ListInAppNotificationsQueryDto, { limit: '0' })).toEqual(['limit']);
      expect(await errorsOf(ListInAppNotificationsQueryDto, { limit: '201' })).toEqual(['limit']);
      expect(await errorsOf(ListInAppNotificationsQueryDto, { before: 'yesterday' })).toEqual(['before']);
      expect(await errorsOf(ListInAppNotificationsQueryDto, { userId: 'other' })).toEqual(['userId']);
    });

    it('accepts uuid ids or all and rejects anything else', async () => {
      expect(await errorsOf(MarkInAppNotificationsReadDto, { ids: [ID] })).toEqual([]);
      expect(await errorsOf(MarkInAppNotificationsReadDto, { all: true })).toEqual([]);
      expect(await errorsOf(MarkInAppNotificationsReadDto, { ids: ['nope'] })).toEqual(['ids']);
      expect(await errorsOf(MarkInAppNotificationsReadDto, { ids: ID })).toEqual(['ids']);
      expect(await errorsOf(MarkInAppNotificationsReadDto, { all: 'yes' })).toEqual(['all']);
      expect(await errorsOf(MarkInAppNotificationsReadDto, { ids: Array.from({ length: 501 }, () => ID) })).toEqual([
        'ids',
      ]);
      expect(await errorsOf(MarkInAppNotificationsReadDto, { userId: ID })).toEqual(['userId']);
    });
  });
});
