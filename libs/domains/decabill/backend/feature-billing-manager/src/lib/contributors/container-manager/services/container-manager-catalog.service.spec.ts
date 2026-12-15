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

  it('ensures the catalog addon for integrated plans without touching the plan', async () => {
    const defaults = { provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }] };

    await service.ensureForPlan(defaults);

    expect(defaults).toEqual({ provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }] });
    expect(addonsRepository.findByKey).toHaveBeenCalledWith('container-manager');
    expect(addonsRepository.create).not.toHaveBeenCalled();
  });

  it('creates the catalog addon when missing, and skips custom-only plans', async () => {
    addonsRepository.findByKey.mockResolvedValue(null);

    await service.ensureForPlan({ provisioningOptions: [{ type: 'custom', cloudInitConfigId: 'c' }] });
    expect(addonsRepository.create).not.toHaveBeenCalled();

    await service.ensureForPlan({ provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }] });
    expect(addonsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ key: 'container-manager' }));
  });
});
