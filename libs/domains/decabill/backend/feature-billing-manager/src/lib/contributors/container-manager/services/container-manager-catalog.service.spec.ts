import { ContainerManagerCatalogService } from './container-manager-catalog.service';

describe('ContainerManagerCatalogService', () => {
  const existing = {
    id: 'cm-id',
    key: 'container-manager',
    implementationType: 'module',
    moduleKey: 'container-manager',
    isActive: true,
  };
  let addonsRepository: { findByKey: jest.Mock; create: jest.Mock; update: jest.Mock };
  let service: ContainerManagerCatalogService;

  beforeEach(() => {
    addonsRepository = {
      findByKey: jest.fn().mockResolvedValue(existing),
      create: jest.fn(async (dto) => ({ id: 'new-id', ...dto })),
      update: jest.fn(async (id, dto) => ({ ...existing, id, ...dto })),
    };
    service = new ContainerManagerCatalogService(addonsRepository as never);
  });

  it('does not force Container Manager onto integrated plans', async () => {
    const result = await service.applyIntegratedPlanDefaults({
      provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }],
    });

    expect(result['allowedAddonIds']).toBeUndefined();
    expect(result['mandatoryAddonIds']).toBeUndefined();
    expect(addonsRepository.findByKey).toHaveBeenCalledWith('container-manager');
  });

  it('keeps Container Manager mandatory where the plan already has it', async () => {
    const result = await service.applyIntegratedPlanDefaults({
      provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }],
      allowedAddonIds: ['cm-id'],
      mandatoryAddonIds: ['cm-id'],
    });

    expect(result['allowedAddonIds']).toEqual(['cm-id']);
    expect(result['mandatoryAddonIds']).toEqual(['cm-id']);
  });

  it('lets admins make Container Manager optional', async () => {
    const result = await service.applyIntegratedPlanDefaults({
      provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }],
      allowedAddonIds: ['cm-id'],
    });

    expect(result['allowedAddonIds']).toEqual(['cm-id']);
    expect(result['mandatoryAddonIds']).toBeUndefined();
  });

  it('creates the catalog addon when missing, and skips custom-only plans', async () => {
    addonsRepository.findByKey.mockResolvedValue(null);

    await service.applyIntegratedPlanDefaults({ provisioningOptions: [{ type: 'custom', cloudInitConfigId: 'c' }] });
    expect(addonsRepository.create).not.toHaveBeenCalled();

    await service.applyIntegratedPlanDefaults({
      provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
    });
    expect(addonsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ key: 'container-manager' }));
  });
});
