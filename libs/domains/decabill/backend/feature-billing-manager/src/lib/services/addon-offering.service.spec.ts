import { BillingIntervalType } from '../entities/service-plan.entity';

import { AddonOfferingService } from './addon-offering.service';

const BACKUPS = '11111111-1111-4111-8111-111111111111';
const NETWORKS = '22222222-2222-4222-8222-222222222222';
const SCRIPT = '33333333-3333-4333-8333-333333333333';

describe('AddonOfferingService', () => {
  const plans = { findAllActiveWithServiceType: jest.fn() };
  const addonsRepository = { findByIds: jest.fn() };
  const children = { childLinksForProvisioningOption: jest.fn(), buildChildResolver: jest.fn() };
  const own = { findActiveModuleKeysForUser: jest.fn() };
  const service = new AddonOfferingService(plans as never, addonsRepository as never, children as never, own as never);
  let catalog: Record<string, unknown>[];
  const plan = (providerConfigDefaults: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
    serviceTypeId: 'type-1',
    serviceType: null,
    billingIntervalType: BillingIntervalType.MONTH,
    providerConfigDefaults: { provisioningOptions: [{ type: 'none' }], ...providerConfigDefaults },
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    own.findActiveModuleKeysForUser.mockResolvedValue([]);
    catalog = [
      { id: BACKUPS, isActive: true, implementationType: 'module', moduleKey: 'backups' },
      { id: NETWORKS, isActive: true, implementationType: 'module', moduleKey: 'networks' },
    ];
    addonsRepository.findByIds.mockImplementation(async (ids: string[]) =>
      catalog.filter((addon) => ids.includes(addon['id'] as string)),
    );
    children.childLinksForProvisioningOption.mockResolvedValue([]);
    children.buildChildResolver.mockResolvedValue({ childrenOf: () => [] });
  });

  it('finds the modules listed by active plans', async () => {
    plans.findAllActiveWithServiceType.mockResolvedValue([plan({ allowedAddonIds: [BACKUPS] }), plan({})]);

    await expect(service.findOfferedModuleKeys(['backups', 'networks'])).resolves.toEqual(['backups']);
    // Everything asked for is listed by a plan: no child lookup.
    children.buildChildResolver.mockClear();
    await expect(service.findOfferedModuleKeys(['backups'])).resolves.toEqual(['backups']);
    expect(children.buildChildResolver).not.toHaveBeenCalled();
  });

  it('counts add-ons that another offered add-on requires, but not its optional children', async () => {
    plans.findAllActiveWithServiceType.mockResolvedValue([plan({ allowedAddonIds: [BACKUPS] })]);
    children.buildChildResolver.mockResolvedValue({
      childrenOf: (id: string) => (id === BACKUPS ? [{ addonId: NETWORKS, mandatory: true }] : []),
    });
    await expect(service.findOfferedModuleKeys(['networks'])).resolves.toEqual(['networks']);

    children.buildChildResolver.mockResolvedValue({
      childrenOf: (id: string) => (id === BACKUPS ? [{ addonId: NETWORKS, mandatory: false }] : []),
    });
    await expect(service.findOfferedModuleKeys(['networks'])).resolves.toEqual([]);
  });

  it('counts mandatory add-ons of a provisioning option, except on one-time plans', async () => {
    const option = { type: 'custom', scriptId: SCRIPT };

    children.childLinksForProvisioningOption.mockResolvedValue([{ addonId: NETWORKS, mandatory: true }]);
    plans.findAllActiveWithServiceType.mockResolvedValue([plan({ provisioningOptions: [option] })]);
    await expect(service.findOfferedModuleKeys(['networks'])).resolves.toEqual(['networks']);
    expect(children.childLinksForProvisioningOption).toHaveBeenCalledWith(option);

    plans.findAllActiveWithServiceType.mockResolvedValue([
      plan({ provisioningOptions: [option] }, { billingIntervalType: BillingIntervalType.ONCE }),
    ]);
    await expect(service.findOfferedModuleKeys(['networks'])).resolves.toEqual([]);
  });

  it('is available when a plan offers it or a service of the customer has it, else refused', async () => {
    plans.findAllActiveWithServiceType.mockResolvedValue([plan({ allowedAddonIds: [BACKUPS] })]);
    await expect(service.assertAvailable('u-1', 'backups')).resolves.toBeUndefined();
    await expect(service.assertAvailable('u-1', 'networks')).rejects.toMatchObject({
      status: 403,
      response: { code: 'ADDON_NOT_OFFERED' },
    });

    own.findActiveModuleKeysForUser.mockResolvedValue(['networks']);
    await expect(service.assertAvailable('u-1', 'networks')).resolves.toBeUndefined();
    await expect(service.findAvailableModuleKeys('u-1', ['backups', 'networks'])).resolves.toEqual([
      'backups',
      'networks',
    ]);
    expect(own.findActiveModuleKeysForUser).toHaveBeenLastCalledWith('u-1', ['backups', 'networks']);
  });

  it('ignores inactive catalog add-ons, plans without a service type and a tenant without plans', async () => {
    catalog[0]['isActive'] = false;
    plans.findAllActiveWithServiceType.mockResolvedValue([
      plan({ allowedAddonIds: [BACKUPS] }),
      plan({ allowedAddonIds: [NETWORKS] }, { serviceTypeId: null }),
    ]);
    await expect(service.findOfferedModuleKeys(['backups', 'networks'])).resolves.toEqual([]);

    plans.findAllActiveWithServiceType.mockResolvedValue([]);
    await expect(service.findOfferedModuleKeys(['backups', 'networks'])).resolves.toEqual([]);
    await expect(service.findOfferedModuleKeys([])).resolves.toEqual([]);
  });
});
