import { BadRequestException } from '@nestjs/common';

import { ScriptEntity } from '../entities/script.entity';

import { ScriptService } from './script.service';

describe('ScriptService', () => {
  const scriptsRepository = { findByIdOrThrow: jest.fn() };
  const service = new ScriptService(scriptsRepository as any);

  beforeEach(() => jest.clearAllMocks());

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

  describe('validateProvisioningPayload', () => {
    it('rejects the module mode for admin payloads', () => {
      expect(() =>
        service.validateProvisioningPayload({
          provisioningMode: 'module',
          workDir: '/opt/custom-app',
          environmentVariables: [],
        } as never),
      ).toThrow('reserved for integrated scripts');
    });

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
});
