import { REQUIRE_SCOPES_KEY, UserRole } from '@forepath/shared/backend/util-access';

import { AdminNetworkServicePresetsController } from './admin-network-service-presets.controller';

const REQUEST = { user: { id: 'person', roles: [UserRole.ADMIN] } } as never;
const OPTIONS = { asAdmin: true, actorUserId: 'person' };
const DTO = { overrides: 'overrides', presetId: 'presetId' };

describe('AdminNetworkServicePresetsController', () => {
  const presets = {
    assignToService: jest.fn(),
    detach: jest.fn(),
    servicePresets: jest.fn(),
    setOverrides: jest.fn(),
    updateService: jest.fn(),
  };
  const controller = new AdminNetworkServicePresetsController(presets as never);

  beforeEach(() => jest.clearAllMocks());

  it('passes requests on as an administrator, with the person who sent them', async () => {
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

  it('refuses customers and requests without a user', async () => {
    await expect(
      controller.getPresets('subscriptionId', 'itemId', { user: { id: 'person', roles: [UserRole.USER] } } as never),
    ).rejects.toThrow();
    await expect(controller.getPresets('subscriptionId', 'itemId')).rejects.toThrow();
    expect(presets.servicePresets).not.toHaveBeenCalled();
  });

  it('has the permission of administrators on every route', () => {
    for (const name of Object.getOwnPropertyNames(AdminNetworkServicePresetsController.prototype).filter(
      (key) => key !== 'constructor',
    )) {
      const handler = (AdminNetworkServicePresetsController.prototype as unknown as Record<string, object>)[name];

      expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, handler)).toEqual(['network:admin']);
    }
  });
});
