import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';

import { NetworkServicePresetsController } from './network-service-presets.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.USER] } } as never;
const OPTIONS = { userId: 'person', actorUserId: 'person' };
const DTO = { overrides: 'overrides', presetId: 'presetId' };

describe('NetworkServicePresetsController', () => {
  const presets = {
    assignToService: jest.fn(),
    detach: jest.fn(),
    servicePresets: jest.fn(),
    setOverrides: jest.fn(),
    updateService: jest.fn(),
  };
  const controller = new NetworkServicePresetsController(presets as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on for the person who sent them', async () => {
    await controller.getPresets('subscriptionId', 'itemId', REQUEST);
    await controller.assignPreset('subscriptionId', 'itemId', DTO as never, REQUEST);
    await controller.setPresetOverrides('subscriptionId', 'itemId', 'assignmentId', DTO as never, REQUEST);
    await controller.updatePreset('subscriptionId', 'itemId', 'assignmentId', REQUEST);
    await controller.detachPreset('subscriptionId', 'itemId', 'assignmentId', REQUEST);

    expect(presets.servicePresets).toHaveBeenCalledWith('subscriptionId', 'itemId', OPTIONS);
    expect(presets.assignToService).toHaveBeenCalledWith('subscriptionId', 'itemId', DTO.presetId, OPTIONS);
    expect(presets.setOverrides).toHaveBeenCalledWith(
      'subscriptionId',
      'itemId',
      'assignmentId',
      DTO.overrides,
      OPTIONS,
    );
    expect(presets.updateService).toHaveBeenCalledWith('subscriptionId', 'itemId', 'assignmentId', OPTIONS);
    expect(presets.detach).toHaveBeenCalledWith('subscriptionId', 'itemId', 'assignmentId', OPTIONS);
  });

  it('refuses requests without a user', async () => {
    await expect(controller.getPresets('subscriptionId', 'itemId')).rejects.toThrow();
    expect(presets.servicePresets).not.toHaveBeenCalled();
  });

  it('has a permission on every route, and a limit on every change', () => {
    for (const name of Object.getOwnPropertyNames(NetworkServicePresetsController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (NetworkServicePresetsController.prototype as unknown as Record<string, object>)[name];
      const isRead = Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET;

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual([isRead ? 'network:read' : 'network:write']);
      expect(Reflect.getMetadataKeys(handler).some((key) => String(key).startsWith('THROTTLER'))).toBe(!isRead);
    }
  });
});
