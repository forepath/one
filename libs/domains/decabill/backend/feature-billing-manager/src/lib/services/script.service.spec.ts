import { BadRequestException, NotFoundException } from '@nestjs/common';

import { createAgenstraControllerStackModule } from '../contributors/agenstra-controller/agenstra-controller.stack';
import { createAgenstraManagerStackModule } from '../contributors/agenstra-manager/agenstra-manager.stack';
import { ScriptEntity } from '../entities/script.entity';
import { resetIntegratedStackKeyAliases } from '../utils/scripts/integrated-provisioning-service';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ScriptService } from './script.service';

describe('ScriptService', () => {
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

  integratedStackRegistry.register(createAgenstraControllerStackModule());
  integratedStackRegistry.register(createAgenstraManagerStackModule());
  integratedStackRegistry.register({ key: 'tab-only-stack', displayName: 'Tabs only' }, { external: true });

  const service = new ScriptService(
    scriptsRepository as any,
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

  describe('sanitizeEnvironmentVariables', () => {
    it('trims keys and syncs hasDefault flags', () => {
      const result = service.sanitizeEnvironmentVariables(
        [{ key: ' API_KEY ', label: ' API Key ', showInOrderForm: true, hasDefault: false }],
        { API_KEY: 'secret' },
      );

      expect(result.environmentVariables).toEqual([
        {
          key: 'API_KEY',
          label: 'API Key',
          showInOrderForm: true,
          hasDefault: true,
        },
      ]);
      expect(result.envDefaultValues).toEqual({ API_KEY: 'secret' });
    });

    it('rejects invalid env key format', () => {
      expect(() =>
        service.sanitizeEnvironmentVariables(
          [{ key: 'bad-key', label: 'Bad', showInOrderForm: false, hasDefault: false }],
          {},
        ),
      ).toThrow(BadRequestException);
    });

    it('skips empty keys and rejects duplicate keys', () => {
      const result = service.sanitizeEnvironmentVariables(
        [
          { key: '', label: 'Empty', showInOrderForm: false, hasDefault: false },
          { key: 'API_KEY', label: 'Key', showInOrderForm: true, hasDefault: false },
        ],
        {},
      );

      expect(result.environmentVariables).toHaveLength(1);

      expect(() =>
        service.sanitizeEnvironmentVariables(
          [
            { key: 'API_KEY', label: 'One', showInOrderForm: false, hasDefault: false },
            { key: 'API_KEY', label: 'Two', showInOrderForm: false, hasDefault: false },
          ],
          {},
        ),
      ).toThrow(BadRequestException);
    });

    it('rejects default values for undeclared keys', () => {
      expect(() =>
        service.sanitizeEnvironmentVariables(
          [{ key: 'API_KEY', label: 'Key', showInOrderForm: true, hasDefault: false }],
          { UNKNOWN: 'value' },
        ),
      ).toThrow(BadRequestException);
    });
  });

  describe('resolveEnvironmentVariables', () => {
    const config = {
      environmentVariables: [
        { key: 'API_KEY', label: 'Key', showInOrderForm: true, hasDefault: true },
        { key: 'REGION', label: 'Region', showInOrderForm: true, hasDefault: false },
      ],
      envDefaultValues: { API_KEY: 'default-key' },
    } as unknown as ScriptEntity;

    it('merges customer overrides over defaults', () => {
      const resolved = service.resolveEnvironmentVariables(config, {
        API_KEY: 'customer-key',
        REGION: 'eu',
      });

      expect(resolved).toEqual({ API_KEY: 'customer-key', REGION: 'eu' });
    });

    it('throws when required variable is missing', () => {
      expect(() => service.resolveEnvironmentVariables(config, { API_KEY: 'only-key' })).toThrow(BadRequestException);
    });

    it('rejects undeclared customer env keys', () => {
      expect(() =>
        service.resolveEnvironmentVariables(config, {
          API_KEY: 'customer-key',
          REGION: 'eu',
          EXTRA: 'injected',
        }),
      ).toThrow(BadRequestException);
    });

    it('ignores null customer overrides and keeps defaults', () => {
      const resolved = service.resolveEnvironmentVariables(config, {
        API_KEY: null,
        REGION: 'eu',
      });

      expect(resolved).toEqual({ API_KEY: 'default-key', REGION: 'eu' });
    });

    it('generates random defaults when configured', () => {
      const randomConfig = {
        environmentVariables: [
          {
            key: 'API_KEY',
            label: 'Key',
            showInOrderForm: false,
            hasDefault: true,
            useRandomDefault: true,
            randomDefaultLength: 24,
            randomDefaultSpecialChars: true,
          },
        ],
        envDefaultValues: {},
      } as unknown as ScriptEntity;
      const resolved = service.resolveEnvironmentVariables(randomConfig, {});

      expect(resolved.API_KEY).toHaveLength(24);
      expect(/[a-z]/.test(resolved.API_KEY)).toBe(true);
      expect(/[A-Z]/.test(resolved.API_KEY)).toBe(true);
      expect(/[0-9]/.test(resolved.API_KEY)).toBe(true);
    });
  });

  describe('findByIdForProvisioning', () => {
    it('rejects inactive configs', async () => {
      scriptsRepository.findByIdOrThrow.mockResolvedValue({ id: 'cfg-1', isActive: false });

      await expect(service.findByIdForProvisioning('cfg-1')).rejects.toThrow(BadRequestException);
    });

    it('returns active configs', async () => {
      const row = { id: 'cfg-1', isActive: true };

      scriptsRepository.findByIdOrThrow.mockResolvedValue(row);

      await expect(service.findByIdForProvisioning('cfg-1')).resolves.toBe(row);
    });
  });

  describe('getOrderFields', () => {
    it('returns only showInOrderForm variables without exposing default values', () => {
      const fields = service.getOrderFields({
        environmentVariables: [
          { key: 'A', label: 'A', showInOrderForm: true, hasDefault: true },
          { key: 'B', label: 'B', showInOrderForm: false, hasDefault: false },
          { key: 'C', label: 'C', showInOrderForm: true, hasDefault: false },
        ],
        envDefaultValues: { A: 'secret-from-admin' },
      } as unknown as ScriptEntity);

      expect(fields).toEqual([
        { key: 'A', label: 'A', description: null, required: false, hasDefault: true },
        { key: 'C', label: 'C', description: null, required: true, hasDefault: false },
      ]);
    });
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

  describe('validateProvisioningPayload', () => {
    it('rejects invalid workDir values', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'simple',
          dockerImage: 'nginx:alpine',
          workDir: '/tmp/evil',
          environmentVariables: [],
        }),
      ).toThrow(BadRequestException);
    });

    it('requires docker image for simple mode', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'simple',
          dockerImage: '',
          environmentVariables: [],
        }),
      ).toThrow(BadRequestException);
    });

    it('requires compose template for compose-template mode', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'compose-template',
          dockerComposeTemplate: '',
          environmentVariables: [],
        }),
      ).toThrow(BadRequestException);
    });

    it('validates compose template placeholders', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'compose-template',
          dockerComposeTemplate: 'image: {{UNKNOWN}}',
          environmentVariables: [],
        }),
      ).toThrow(BadRequestException);
    });

    it('wraps compose template interpolation errors', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'compose-template',
          dockerComposeTemplate: 'image: {{API_KEY}}',
          environmentVariables: [],
        }),
      ).toThrow(BadRequestException);
    });

    it('requires user data template for user-data-template mode', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'user-data-template',
          userDataTemplate: '',
          environmentVariables: [],
        }),
      ).toThrow(BadRequestException);
    });

    it('accepts valid user-data template', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'user-data-template',
          userDataTemplate: '#!/bin/bash\necho {{HOSTNAME}}',
          environmentVariables: [],
        }),
      ).not.toThrow();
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
      await expect(service.findByIdForProvisioning('int-1')).rejects.toThrow('is integrated');
      await expect(
        service.buildOrderProvisioningOptions({ provisioningOptions: [{ type: 'custom', scriptId: 'int-1' }] }),
      ).rejects.toThrow('is integrated');
    });

    it('rejects the module mode for admin payloads', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'module',
          workDir: '/opt/custom-app',
          environmentVariables: [],
        } as never),
      ).toThrow('reserved for integrated scripts');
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
