import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';

import { NetworkPresetsController } from './network-presets.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.USER] } } as never;
const OPTIONS = { userId: 'person', actorUserId: 'person' };
const DTO = { services: 'services' };
const QUERY = { kind: 'kind' };

describe('NetworkPresetsController', () => {
  const presets = {
    assign: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    list: jest.fn(),
    listServices: jest.fn(),
    remove: jest.fn(),
    resumeRollout: jest.fn(),
    update: jest.fn(),
  };
  const controller = new NetworkPresetsController(presets as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the person who sent them', async () => {
    await controller.listServices(REQUEST);
    await controller.list(QUERY as never, REQUEST);
    await controller.create(DTO as never, REQUEST);
    await controller.get('id', REQUEST);
    await controller.update('id', DTO as never, REQUEST);
    await controller.remove('id', REQUEST);
    await controller.assign('id', DTO as never, REQUEST);
    await controller.resumeRollout('id', REQUEST);

    expect(presets.listServices).toHaveBeenCalledWith(OPTIONS);
    expect(presets.list).toHaveBeenCalledWith(QUERY.kind, OPTIONS);
    expect(presets.create).toHaveBeenCalledWith(DTO, OPTIONS);
    expect(presets.get).toHaveBeenCalledWith('id', OPTIONS);
    expect(presets.update).toHaveBeenCalledWith('id', DTO, OPTIONS);
    expect(presets.remove).toHaveBeenCalledWith('id', OPTIONS);
    expect(presets.assign).toHaveBeenCalledWith('id', DTO.services, OPTIONS);
    expect(presets.resumeRollout).toHaveBeenCalledWith('id', OPTIONS);
  });

  it('refuses requests without a user', async () => {
    await expect(controller.listServices()).rejects.toThrow();
    expect(presets.listServices).not.toHaveBeenCalled();
  });

  it('has a permission on every route, and a limit on every change', () => {
    for (const name of Object.getOwnPropertyNames(NetworkPresetsController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (NetworkPresetsController.prototype as unknown as Record<string, object>)[name];
      const isRead = Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET;

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual([isRead ? 'network:read' : 'network:write']);
      expect(Reflect.getMetadataKeys(handler).some((key) => String(key).startsWith('THROTTLER'))).toBe(!isRead);
    }
  });
});
