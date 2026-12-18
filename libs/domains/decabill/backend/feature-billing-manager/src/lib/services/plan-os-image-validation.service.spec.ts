import { BadRequestException } from '@nestjs/common';

import { PlanOsImageValidationService } from './plan-os-image-validation.service';

function createService() {
  const osImageSelection = { assertPlanOsImageConfiguration: jest.fn().mockResolvedValue(undefined) };
  const addonChildren = {
    expandOrderSelection: jest.fn(async (params: { selection: { service: string; scriptId?: string } }) => ({
      addonIds: params.selection.service === 'custom' ? ['addon-1', 'addon-2'] : [],
      allowedIds: [],
    })),
  };
  const addonsRepository = {
    findByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, name: `Addon ${id}`, compatibleOsImages: ['ubuntu-*'] })),
    ),
  };
  const serviceTypesRepository = {
    findByIdOrThrow: jest.fn().mockResolvedValue({
      id: 'type-1',
      provider: 'hetzner',
      allowedProviders: ['hetzner', 'digital-ocean'],
      providerDefaults: { HETZNER_API_TOKEN: 'tok' },
    }),
  };
  const servicePlansRepository = { findAllActiveWithServiceType: jest.fn().mockResolvedValue([]) };
  const service = new PlanOsImageValidationService(
    osImageSelection as never,
    addonChildren as never,
    addonsRepository as never,
    serviceTypesRepository as never,
    servicePlansRepository as never,
    { findById: jest.fn(async (id: string) => ({ id, name: `Script ${id}` })) } as never,
  );

  return { service, osImageSelection, addonChildren, addonsRepository, serviceTypesRepository, servicePlansRepository };
}

const PLAN = {
  serviceTypeId: 'type-1',
  allowCustomerOsImageSelection: true,
  allowedOsImages: ['ubuntu-26.04'],
  allowCustomerProviderSelection: true,
  allowedProviders: [],
  providerConfigDefaults: {
    provisioningOptions: [{ type: 'none' }, { type: 'custom', scriptId: 'script-1' }],
  },
};

describe('PlanOsImageValidationService', () => {
  describe('assertPlan', () => {
    it('skips plans without service type', async () => {
      const { service, serviceTypesRepository, osImageSelection } = createService();

      await service.assertPlan({ ...PLAN, serviceTypeId: null } as never);

      expect(serviceTypesRepository.findByIdOrThrow).not.toHaveBeenCalled();
      expect(osImageSelection.assertPlanOsImageConfiguration).not.toHaveBeenCalled();
    });

    it('builds options with mandatory addons from the addon expansion', async () => {
      const { service, osImageSelection, addonChildren, addonsRepository } = createService();

      await service.assertPlan(PLAN as never);

      expect(addonChildren.expandOrderSelection).toHaveBeenCalledWith({
        providerConfigDefaults: PLAN.providerConfigDefaults,
        requestedAddonIds: [],
        selection: { service: 'none' },
      });
      expect(addonChildren.expandOrderSelection).toHaveBeenCalledWith({
        providerConfigDefaults: PLAN.providerConfigDefaults,
        requestedAddonIds: [],
        selection: { service: 'custom', scriptId: 'script-1' },
      });
      expect(addonsRepository.findByIds).toHaveBeenCalledTimes(1);
      expect(addonsRepository.findByIds).toHaveBeenCalledWith(['addon-1', 'addon-2']);

      const call = osImageSelection.assertPlanOsImageConfiguration.mock.calls[0][0];

      expect(call.plan).toBe(PLAN);
      expect(call.providers).toEqual(['hetzner', 'digital-ocean']);
      expect(call.providerDefaults).toEqual({ HETZNER_API_TOKEN: 'tok' });
      expect(call.scriptOverrides).toBeUndefined();
      expect(call.options).toEqual([
        { option: { type: 'none' }, label: expect.any(String), mandatoryAddons: [] },
        {
          option: { type: 'custom', scriptId: 'script-1' },
          label: 'Script script-1',
          mandatoryAddons: [
            { id: 'addon-1', name: 'Addon addon-1', compatibleOsImages: ['ubuntu-*'] },
            { id: 'addon-2', name: 'Addon addon-2', compatibleOsImages: ['ubuntu-*'] },
          ],
        },
      ]);
    });

    it('applies addon and script overrides', async () => {
      const { service, osImageSelection } = createService();
      const scripts = new Map([['script-1', ['debian-*']]]);

      await service.assertPlan(PLAN as never, { addons: new Map([['addon-2', ['debian-12']]]), scripts });

      const call = osImageSelection.assertPlanOsImageConfiguration.mock.calls[0][0];

      expect(call.scriptOverrides).toBe(scripts);
      expect(call.options[1].mandatoryAddons).toEqual([
        { id: 'addon-1', name: 'Addon addon-1', compatibleOsImages: ['ubuntu-*'] },
        { id: 'addon-2', name: 'Addon addon-2', compatibleOsImages: ['debian-12'] },
      ]);
    });

    it('propagates validation errors', async () => {
      const { service, osImageSelection } = createService();

      osImageSelection.assertPlanOsImageConfiguration.mockRejectedValue(new BadRequestException('nope'));

      await expect(service.assertPlan(PLAN as never)).rejects.toThrow('nope');
    });
  });

  describe('assertActivePlansStillValid', () => {
    it('checks only affected plans with a service type', async () => {
      const { service, servicePlansRepository, osImageSelection } = createService();

      servicePlansRepository.findAllActiveWithServiceType.mockResolvedValue([
        { ...PLAN, id: 'p1', name: 'Affected' },
        { ...PLAN, id: 'p2', name: 'Unaffected' },
        { ...PLAN, id: 'p3', name: 'No type', serviceTypeId: null },
      ]);
      const affects = jest.fn((plan: { id: string }) => plan.id !== 'p2');

      await service.assertActivePlansStillValid(affects as never);

      expect(osImageSelection.assertPlanOsImageConfiguration).toHaveBeenCalledTimes(1);
      expect(osImageSelection.assertPlanOsImageConfiguration.mock.calls[0][0].plan.id).toBe('p1');
      expect(affects).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'p3' }));
    });

    it('wraps a BadRequestException with the plan name', async () => {
      const { service, servicePlansRepository, osImageSelection } = createService();

      servicePlansRepository.findAllActiveWithServiceType.mockResolvedValue([{ ...PLAN, id: 'p1', name: 'Gold' }]);
      osImageSelection.assertPlanOsImageConfiguration.mockRejectedValue(new BadRequestException('No OS image'));

      const error = await service.assertActivePlansStillValid(() => true).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toBe('Service plan "Gold" would become unorderable: No OS image');
    });

    it('passes overrides and rethrows non-validation errors unchanged', async () => {
      const { service, servicePlansRepository, osImageSelection } = createService();
      const failure = new Error('db down');
      const scripts = new Map([['script-1', ['ubuntu-*']]]);

      servicePlansRepository.findAllActiveWithServiceType.mockResolvedValue([{ ...PLAN, id: 'p1', name: 'Gold' }]);
      osImageSelection.assertPlanOsImageConfiguration.mockRejectedValue(failure);

      await expect(service.assertActivePlansStillValid(() => true, { scripts })).rejects.toBe(failure);
      expect(osImageSelection.assertPlanOsImageConfiguration.mock.calls[0][0].scriptOverrides).toBe(scripts);
    });
  });
});
