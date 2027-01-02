import {
  buildStrictProviderDefaults,
  hasCompleteProviderCredentials,
  registerProviderEnvDefaultFields,
  requireProviderCredentialValues,
  resolveProviderCredentialValues,
  CustomerCloudCredentialsMissingError,
  getProvisioningCredentials,
  requireProviderApiToken,
  getProviderEnvDefaultFieldKeys,
  maskProviderDefaultsForResponse,
  resolveProviderApiToken,
  resolveProviderEnvValue,
  sanitizeProviderDefaults,
} from './provider-env-defaults.utils';

describe('provider-env-defaults.utils', () => {
  const originalEnv = process.env;
  const required = (envKey: string, sensitive = true) =>
    ({ envKey, label: envKey, sensitive, type: 'string', required: true }) as const;

  beforeAll(() => {
    registerProviderEnvDefaultFields('hetzner', [required('HETZNER_API_TOKEN')]);
    registerProviderEnvDefaultFields('digital-ocean', [required('DIGITALOCEAN_API_TOKEN')]);
    registerProviderEnvDefaultFields('aws', [
      required('AWS_PROVISIONING_ACCESS_KEY_ID'),
      required('AWS_PROVISIONING_SECRET_ACCESS_KEY'),
    ]);
    registerProviderEnvDefaultFields('dataforest', [
      required('DATAFOREST_API_TOKEN'),
      required('DATAFOREST_PROJECT_ID', false),
    ]);
  });

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.HETZNER_API_TOKEN;
    delete process.env.DIGITALOCEAN_API_TOKEN;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('sanitizeProviderDefaults', () => {
    it('should keep allowed non-empty keys and strip unknown or blank values', () => {
      const result = sanitizeProviderDefaults(
        {
          HETZNER_API_TOKEN: '  secret  ',
          UNKNOWN: 'x',
          HETZNER_OTHER: '',
        },
        getProviderEnvDefaultFieldKeys('hetzner'),
      );

      expect(result).toEqual({ HETZNER_API_TOKEN: 'secret' });
    });
  });

  describe('resolveProviderEnvValue', () => {
    it('should prefer stored override over environment', () => {
      process.env.HETZNER_API_TOKEN = 'env-token';

      expect(resolveProviderEnvValue('HETZNER_API_TOKEN', { HETZNER_API_TOKEN: 'override' })).toBe('override');
    });

    it('should fall back to environment when override is missing or empty', () => {
      process.env.HETZNER_API_TOKEN = 'env-token';

      expect(resolveProviderEnvValue('HETZNER_API_TOKEN', {})).toBe('env-token');
      expect(resolveProviderEnvValue('HETZNER_API_TOKEN', { HETZNER_API_TOKEN: '   ' })).toBe('env-token');
    });
  });

  describe('resolveProviderApiToken', () => {
    it('should resolve hetzner and digital-ocean tokens', () => {
      process.env.HETZNER_API_TOKEN = 'hetzner-env';
      process.env.DIGITALOCEAN_API_TOKEN = 'do-env';

      expect(resolveProviderApiToken('hetzner', {})).toBe('hetzner-env');
      expect(resolveProviderApiToken('digital-ocean', {})).toBe('do-env');
      expect(resolveProviderApiToken('hetzner', { HETZNER_API_TOKEN: 'custom' })).toBe('custom');
    });
  });

  describe('maskProviderDefaultsForResponse', () => {
    it('should expose configured flags without secret values', () => {
      const masked = maskProviderDefaultsForResponse({ HETZNER_API_TOKEN: 'secret' }, [
        { envKey: 'HETZNER_API_TOKEN', label: 'API token', sensitive: true, type: 'string' },
      ]);

      expect(masked).toEqual({ providerDefaultsConfigured: { HETZNER_API_TOKEN: true } });
      expect(masked).not.toHaveProperty('HETZNER_API_TOKEN');
    });
  });

  describe('strict (customer cloud) credentials', () => {
    it('never resolves the platform env token for strict defaults', () => {
      process.env.HETZNER_API_TOKEN = 'platform';

      expect(resolveProviderApiToken('hetzner', buildStrictProviderDefaults({}))).toBeUndefined();
      expect(resolveProviderApiToken('hetzner', buildStrictProviderDefaults({ HETZNER_API_TOKEN: ' c ' }))).toBe('c');
    });

    it('drops prototype keys from stored credentials', () => {
      const defaults = buildStrictProviderDefaults(
        JSON.parse('{"__proto__":{"polluted":"x"},"constructor":"y","HETZNER_API_TOKEN":"c"}') as Record<
          string,
          string
        >,
      );

      expect(defaults).toEqual({ HETZNER_API_TOKEN: 'c', __decabillCustomerCloudCredentials: 'true' });
      expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    });

    it('throws instead of returning empty strict credentials', () => {
      process.env.HETZNER_API_TOKEN = 'platform';

      expect(() => getProvisioningCredentials('hetzner', buildStrictProviderDefaults({}))).toThrow(
        CustomerCloudCredentialsMissingError,
      );
      expect(getProvisioningCredentials('hetzner', buildStrictProviderDefaults({ HETZNER_API_TOKEN: 'c' }))).toEqual({
        apiToken: 'c',
        strict: true,
        values: { HETZNER_API_TOKEN: 'c' },
      });
    });

    it('lets provider modules fall back only for platform credentials', () => {
      expect(requireProviderApiToken(undefined)).toBeUndefined();
      expect(requireProviderApiToken({})).toBeUndefined();
      expect(requireProviderApiToken({ apiToken: 't' })).toBe('t');
      expect(() => requireProviderApiToken({ strict: true })).toThrow(CustomerCloudCredentialsMissingError);
      expect(() => requireProviderApiToken({ strict: true, apiToken: '  ' })).toThrow(
        CustomerCloudCredentialsMissingError,
      );
    });
  });

  describe('multi-field credentials', () => {
    const overrides = { AWS_PROVISIONING_ACCESS_KEY_ID: 'own-id', AWS_PROVISIONING_SECRET_ACCESS_KEY: 'own-secret' };

    beforeEach(() => {
      process.env.AWS_PROVISIONING_ACCESS_KEY_ID = 'platform-id';
      process.env.AWS_PROVISIONING_SECRET_ACCESS_KEY = 'platform-secret';
    });

    it('uses the platform set or the complete override', () => {
      expect(getProvisioningCredentials('aws', {})).toEqual({
        apiToken: 'platform-id',
        values: {
          AWS_PROVISIONING_ACCESS_KEY_ID: 'platform-id',
          AWS_PROVISIONING_SECRET_ACCESS_KEY: 'platform-secret',
        },
      });
      expect(resolveProviderCredentialValues('aws', overrides)).toEqual(overrides);
    });

    it('never completes a partial override from the platform', () => {
      const partial = { AWS_PROVISIONING_ACCESS_KEY_ID: 'own-id' };

      expect(resolveProviderCredentialValues('aws', partial)).toEqual(partial);
      expect(hasCompleteProviderCredentials('aws', partial)).toBe(false);
      expect(hasCompleteProviderCredentials('aws', {})).toBe(true);
    });

    it('keeps an incomplete service type set instead of switching to the platform account', () => {
      expect(getProvisioningCredentials('aws', { AWS_PROVISIONING_SECRET_ACCESS_KEY: 'only-secret' })).toEqual({
        values: { AWS_PROVISIONING_SECRET_ACCESS_KEY: 'only-secret' },
      });
    });

    it('never uses the platform project with the dataforest token of a customer', () => {
      process.env.DATAFOREST_API_TOKEN = 'platform-token';
      process.env.DATAFOREST_PROJECT_ID = 'platform-project';

      expect(hasCompleteProviderCredentials('dataforest', { DATAFOREST_API_TOKEN: 'own' })).toBe(false);
      expect(() =>
        getProvisioningCredentials('dataforest', buildStrictProviderDefaults({ DATAFOREST_API_TOKEN: 'own' })),
      ).toThrow(CustomerCloudCredentialsMissingError);
    });

    it('rejects incomplete strict credentials', () => {
      expect(() =>
        getProvisioningCredentials('aws', buildStrictProviderDefaults({ AWS_PROVISIONING_ACCESS_KEY_ID: 'c' })),
      ).toThrow(CustomerCloudCredentialsMissingError);
      expect(() => requireProviderCredentialValues('aws', { strict: true })).toThrow(
        CustomerCloudCredentialsMissingError,
      );
    });

    it('ignores the generic AWS variables of other clients', () => {
      delete process.env.AWS_PROVISIONING_ACCESS_KEY_ID;
      delete process.env.AWS_PROVISIONING_SECRET_ACCESS_KEY;
      process.env.AWS_ACCESS_KEY_ID = 's3';
      process.env.AWS_SECRET_ACCESS_KEY = 's3';

      expect(hasCompleteProviderCredentials('aws', {})).toBe(false);
    });

    it('supports plugin providers and leaves earlier definitions alone', () => {
      registerProviderEnvDefaultFields('plugin-x', [
        { envKey: 'PLUGIN_X_KEY', label: 'Key', sensitive: true, type: 'string' },
        { envKey: 'PLUGIN_X_NOTE', label: 'Note', sensitive: false, type: 'string', required: false },
      ]);
      registerProviderEnvDefaultFields('aws', [required('OTHER')]);

      expect(hasCompleteProviderCredentials('plugin-x', { PLUGIN_X_KEY: 'k' })).toBe(true);
      expect(hasCompleteProviderCredentials('plugin-x', {})).toBe(false);
      expect(hasCompleteProviderCredentials('no-fields', {})).toBe(true);
      expect(hasCompleteProviderCredentials('aws', {})).toBe(true);
      expect(getProvisioningCredentials('plugin-x', buildStrictProviderDefaults({ PLUGIN_X_KEY: 'k' })).strict).toBe(
        true,
      );
    });
  });
});
