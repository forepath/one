import { BadRequestException, NotFoundException } from '@nestjs/common';

import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import { ScriptService } from '../../services/script.service';
import { CONSOLE_STACK, HEADLESS_STACK } from '../../testing/integrated-stacks.testing';
import { resetIntegratedStackKeyAliases } from '../../utils/scripts/integrated-provisioning-service';

import { PlanProvisioningService } from './plan-provisioning.service';

describe('PlanProvisioningService', () => {
  const scriptsRepository = {
    findByIdOrThrow: jest.fn(),
    findByModuleKey: jest.fn().mockResolvedValue([]),
  };
  const servicePlansRepository = {
    findAll: jest.fn().mockResolvedValue([]),
    findByIdOrThrow: jest.fn(),
  };
  const serviceTypesRepository = {
    findByIdOrThrow: jest.fn().mockResolvedValue({ id: 'st-1', provider: 'hetzner' }),
  };
  const providerCatalogDispatchService = {
    requiresProvisioning: jest.fn((provider: string) => provider === 'hetzner' || provider === 'digital-ocean'),
  };
  const integratedStackRegistry = new IntegratedStackRegistryService();

  integratedStackRegistry.register(CONSOLE_STACK);
  integratedStackRegistry.register(HEADLESS_STACK);
  integratedStackRegistry.register({ key: 'tab-only-stack', displayName: 'Tabs only' }, { external: true });

  const service = new PlanProvisioningService(
    scriptsRepository as any,
    new ScriptService(scriptsRepository as any),
    servicePlansRepository as any,
    serviceTypesRepository as any,
    providerCatalogDispatchService as any,
    undefined,
    integratedStackRegistry,
  );

  afterAll(() => {
    resetIntegratedStackKeyAliases();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    serviceTypesRepository.findByIdOrThrow.mockResolvedValue({ id: 'st-1', provider: 'hetzner' });
    servicePlansRepository.findAll.mockResolvedValue([]);
    scriptsRepository.findByModuleKey.mockResolvedValue([]);
  });

  describe('getOrderFieldsForPlan', () => {
    it('returns order fields when config is on the plan', async () => {
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        providerConfigDefaults: {
          provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
        },
      });
      scriptsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'cfg-1',
        isActive: true,
        environmentVariables: [{ key: 'API_KEY', label: 'Key', showInOrderForm: true, hasDefault: false }],
      });

      const fields = await service.getOrderFieldsForPlan('plan-1', 'cfg-1');

      expect(fields).toEqual([{ key: 'API_KEY', label: 'Key', description: null, required: true, hasDefault: false }]);
    });

    it('returns 404 when config is not on the plan', async () => {
      servicePlansRepository.findByIdOrThrow.mockResolvedValue({
        id: 'plan-1',
        providerConfigDefaults: {
          provisioningOptions: [{ type: 'custom', scriptId: 'cfg-other' }],
        },
      });

      await expect(service.getOrderFieldsForPlan('plan-1', 'cfg-1')).rejects.toThrow(NotFoundException);
      expect(scriptsRepository.findByIdOrThrow).not.toHaveBeenCalled();
    });
  });

  describe('assertNotReferencedByActivePlans', () => {
    it('paginates through service plans when checking references', async () => {
      servicePlansRepository.findAll
        .mockResolvedValueOnce(
          Array.from({ length: 100 }, (_, index) => ({
            id: `plan-${index}`,
            isActive: false,
            providerConfigDefaults: {},
          })),
        )
        .mockResolvedValueOnce([
          {
            id: 'plan-ref',
            isActive: true,
            providerConfigDefaults: {
              provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
            },
          },
        ]);

      await expect(service.assertNotReferencedByActivePlans('cfg-1')).rejects.toThrow(BadRequestException);
      expect(servicePlansRepository.findAll).toHaveBeenNthCalledWith(1, 100, 0);
      expect(servicePlansRepository.findAll).toHaveBeenNthCalledWith(2, 100, 100);
    });

    it('detects legacy scriptId references', async () => {
      servicePlansRepository.findAll.mockResolvedValueOnce([
        {
          id: 'plan-legacy',
          isActive: true,
          providerConfigDefaults: { scriptId: 'cfg-1', service: 'custom' },
        },
      ]);

      await expect(service.assertNotReferencedByActivePlans('cfg-1')).rejects.toThrow(BadRequestException);
    });

    it('detects legacy scriptIds array references', async () => {
      servicePlansRepository.findAll.mockResolvedValueOnce([
        {
          id: 'plan-legacy',
          isActive: true,
          providerConfigDefaults: { scriptIds: ['cfg-2'] },
        },
      ]);

      await expect(service.assertNotReferencedByActivePlans('cfg-2')).rejects.toThrow(BadRequestException);
    });
  });

  describe('assertActiveConfigForPlanDefaults', () => {
    it('requires provisioning options for provisionable service types', async () => {
      await expect(service.assertActiveConfigForPlanDefaults('st-1', {})).rejects.toThrow(BadRequestException);
    });

    it('allows empty provisioning options for non-provisionable service types', async () => {
      serviceTypesRepository.findByIdOrThrow.mockResolvedValue({ id: 'st-1', provider: 'manual' });

      await expect(service.assertActiveConfigForPlanDefaults('st-1', {})).resolves.toBeUndefined();
      expect(scriptsRepository.findByIdOrThrow).not.toHaveBeenCalled();
    });

    it('validates each custom option in provisioningOptions', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({ id: 'cfg-1', isActive: true });

      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [
            { type: 'integrated', service: 'agenstra-controller' },
            { type: 'custom', scriptId: 'cfg-1' },
          ],
        }),
      ).resolves.toBeUndefined();

      expect(scriptsRepository.findByIdOrThrow).toHaveBeenCalledWith('cfg-1');
    });

    it('loads config in current tenant and rejects inactive templates', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({ id: 'cfg-1', isActive: false });

      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(scriptsRepository.findByIdOrThrow).toHaveBeenCalledWith('cfg-1');
    });

    it('accepts active config in current tenant', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({ id: 'cfg-1', isActive: true });

      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
        }),
      ).resolves.toBeUndefined();
    });

    it('accepts a none-only plan for provisionable service types without touching scripts', async () => {
      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', { provisioningOptions: [{ type: 'none' }] }),
      ).resolves.toBeUndefined();
      expect(scriptsRepository.findByIdOrThrow).not.toHaveBeenCalled();
    });

    it('still rejects provisionable plans whose provisioningOptions are all unparseable', async () => {
      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', { provisioningOptions: [{ type: 'bogus' }] }),
      ).rejects.toThrow('At least one provisioning option is required for this service type');
    });
  });

  describe('integrated stacks of plans', () => {
    it('rejects plans offering stacks that are not registered or cannot provision', async () => {
      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [{ type: 'integrated', service: 'unknown-stack' }],
        }),
      ).rejects.toThrow('integrated stack unknown-stack is not available');
      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [{ type: 'integrated', service: 'tab-only-stack' }],
        }),
      ).rejects.toThrow('integrated stack tab-only-stack cannot provision servers');
      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
        }),
      ).resolves.toBeUndefined();
    });

    it('offers only registered, provisionable stacks with the label the stack declares', async () => {
      const options = await service.buildOrderProvisioningOptions({
        provisioningOptions: [
          { type: 'integrated', service: 'unknown-stack' },
          { type: 'integrated', service: 'manager' },
          { type: 'none' },
        ],
      });

      expect(options.map((option) => option.optionKey)).toEqual(['integrated:agenstra-manager', 'none']);
      expect(options[0]).toEqual(
        expect.objectContaining({ label: 'Agenstra Manager', description: 'Runs the agent manager only.' }),
      );
    });

    it('uses the name and description of the tenant integrated script', async () => {
      scriptsRepository.findByModuleKey.mockResolvedValue([
        { id: 's1', isIntegrated: true, name: 'AI Workers', description: 'Sandboxed agents' },
      ]);

      const [option] = await service.buildOrderProvisioningOptions({
        provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
      });

      expect(option).toEqual(expect.objectContaining({ label: 'AI Workers', description: 'Sandboxed agents' }));
    });

    it('never offers an integrated script as a custom option', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'int-1',
        isActive: true,
        isIntegrated: true,
        provisioningMode: 'module',
        moduleKey: 'agenstra-manager',
      });

      await expect(
        service.assertActiveConfigForPlanDefaults('st-1', {
          provisioningOptions: [{ type: 'custom', scriptId: 'int-1' }],
        }),
      ).rejects.toThrow('is integrated');
      await expect(new ScriptService(scriptsRepository as never).findByIdForProvisioning('int-1')).rejects.toThrow(
        'is integrated',
      );
      await expect(
        service.buildOrderProvisioningOptions({ provisioningOptions: [{ type: 'custom', scriptId: 'int-1' }] }),
      ).rejects.toThrow('is integrated');
    });
  });

  describe('buildOrderProvisioningOptions (none)', () => {
    it('returns the no-provisioning option with a fixed label', async () => {
      const options = await service.buildOrderProvisioningOptions({
        provisioningOptions: [{ type: 'integrated', service: 'agenstra-controller' }, { type: 'none' }],
      });

      expect(options).toEqual([
        expect.objectContaining({ optionKey: 'integrated:agenstra-controller', type: 'integrated' }),
        expect.objectContaining({ optionKey: 'none', type: 'none', label: 'No provisioning' }),
      ]);
      expect(options[1].service).toBeUndefined();
      expect(options[1].scriptId).toBeUndefined();
    });
  });

  describe('buildOrderProvisioningOptions', () => {
    it('returns integrated and custom labels', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'cfg-1',
        name: 'WordPress',
        description: 'Blog stack',
        isActive: true,
      });

      const options = await service.buildOrderProvisioningOptions({
        provisioningOptions: [
          { type: 'integrated', service: 'agenstra-manager' },
          { type: 'custom', scriptId: 'cfg-1' },
        ],
      });

      expect(options).toEqual([
        expect.objectContaining({
          optionKey: 'integrated:agenstra-manager',
          type: 'integrated',
          label: 'Agenstra Manager',
        }),
        expect.objectContaining({
          optionKey: 'custom:cfg-1',
          type: 'custom',
          scriptId: 'cfg-1',
          label: 'WordPress',
          description: 'Blog stack',
        }),
      ]);
    });

    it('falls back to legacy service defaults', async () => {
      const options = await service.buildOrderProvisioningOptions({ service: 'agenstra-manager', region: 'fsn1' });

      expect(options).toEqual([
        expect.objectContaining({
          optionKey: 'integrated:agenstra-manager',
          type: 'integrated',
          label: 'Agenstra Manager',
        }),
      ]);
    });

    it('rejects plans whose configured options are all inactive', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'cfg-1',
        name: 'WordPress',
        isActive: false,
      });

      await expect(
        service.buildOrderProvisioningOptions({
          provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('omits inactive custom options when other options remain active', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({
        id: 'cfg-inactive',
        name: 'Inactive',
        isActive: false,
      });

      await expect(
        service.buildOrderProvisioningOptions({
          provisioningOptions: [
            { type: 'integrated', service: 'agenstra-controller' },
            { type: 'custom', scriptId: 'cfg-inactive' },
            { type: 'custom', scriptId: 'cfg-active' },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
