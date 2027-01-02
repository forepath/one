import {
  attachCustomerCloudAccount,
  buildOrderAuthProviderConfig,
  buildPlanOrderRequestedConfig,
  createDefaultIntegratedOrderConfig,
  createDefaultOidcOrderConfig,
  createDefaultSamlOrderConfig,
  isOrderAuthMethodSupported,
  supportedOrderAuthMethod,
} from './plan-order-requested-config.util';

/** What the first-party stacks declare (order provisioning options). */
const CONSOLE_STACK = {
  productConfigFields: [
    'authenticationMethod',
    'staticApiKey',
    'smtp',
    'oidc',
    'saml',
    'disableSignup',
    'hetznerApiToken',
    'digitaloceanApiToken',
  ],
  authenticationMethods: ['users', 'api-key', 'oidc', 'saml'] as const,
};
const MANAGER_STACK = {
  productConfigFields: ['authenticationMethod', 'staticApiKey', 'smtp', 'oidc', 'git'],
  authenticationMethods: ['api-key', 'oidc'] as const,
};
const baseParams = {
  customOrderFields: [],
  customEnv: {},
  provisioningOptionKey: '',
  showProvisioningPicker: false,
  provisioningProvider: '',
  hasProviderSelection: false,
  geographyFieldKey: null,
  provisioningLocation: '',
  provisioningServerType: '',
};

describe('plan-order-requested-config auth helpers', () => {
  it('uses the auth methods the stack declares', () => {
    expect(isOrderAuthMethodSupported(MANAGER_STACK, 'api-key')).toBe(true);
    expect(isOrderAuthMethodSupported(MANAGER_STACK, 'oidc')).toBe(true);
    expect(isOrderAuthMethodSupported(MANAGER_STACK, 'saml')).toBe(false);
    expect(isOrderAuthMethodSupported(MANAGER_STACK, 'users')).toBe(false);
    expect(isOrderAuthMethodSupported(CONSOLE_STACK, 'saml')).toBe(true);
    expect(isOrderAuthMethodSupported(CONSOLE_STACK, 'users')).toBe(true);
  });

  it('keeps a supported method and falls back to the first supported one', () => {
    expect(supportedOrderAuthMethod(MANAGER_STACK, 'oidc')).toBe('oidc');
    expect(supportedOrderAuthMethod(MANAGER_STACK, 'users')).toBe('api-key');
    expect(supportedOrderAuthMethod({ authenticationMethods: [] }, 'users')).toBe('users');
  });

  it('builds the oidc object with required fields and trimmed optional ones', () => {
    const oidc = {
      ...createDefaultOidcOrderConfig(),
      issuer: ' https://idp.example.com/realms/x ',
      clientId: 'api',
      frontendClientId: 'console',
    };

    expect(
      buildOrderAuthProviderConfig({ authenticationMethod: 'oidc', oidc, saml: createDefaultSamlOrderConfig() }),
    ).toEqual({
      oidc: {
        issuer: 'https://idp.example.com/realms/x',
        clientId: 'api',
        clientSecret: '',
        frontendClientId: 'console',
      },
    });
  });

  it('builds the saml object', () => {
    const saml = { ...createDefaultSamlOrderConfig(), idpSsoUrl: 'https://idp/sso', idpCert: 'PEM', idpIssuer: 'idp' };

    expect(
      buildOrderAuthProviderConfig({ authenticationMethod: 'saml', oidc: createDefaultOidcOrderConfig(), saml }),
    ).toEqual({
      saml: { idpSsoUrl: 'https://idp/sso', idpCert: 'PEM', idpIssuer: 'idp' },
    });
  });

  it('adds no provider object for users / api-key and never sends keycloak', () => {
    const integrated = {
      ...createDefaultIntegratedOrderConfig(),
      ...CONSOLE_STACK,
      authenticationMethod: 'users' as const,
    };
    const config = buildPlanOrderRequestedConfig({ ...baseParams, integrated });

    expect(config['oidc']).toBeUndefined();
    expect(config['saml']).toBeUndefined();
    expect(config['keycloak']).toBeUndefined();
  });

  it('includes the oidc object in the requested config', () => {
    const integrated = {
      ...createDefaultIntegratedOrderConfig(),
      ...CONSOLE_STACK,
      authenticationMethod: 'oidc' as const,
      oidc: { ...createDefaultOidcOrderConfig(), issuer: 'https://idp', clientId: 'api', clientSecret: 's' },
    };
    const config = buildPlanOrderRequestedConfig({ ...baseParams, integrated });

    expect(config['authenticationMethod']).toBe('oidc');
    expect(config['oidc']).toEqual({ issuer: 'https://idp', clientId: 'api', clientSecret: 's' });
  });
});

describe('buildPlanOrderRequestedConfig for integrated stacks', () => {
  it('sends only the product fields the stack declares', () => {
    const manager = buildPlanOrderRequestedConfig({
      ...baseParams,
      integrated: {
        ...createDefaultIntegratedOrderConfig(),
        ...MANAGER_STACK,
        service: 'agenstra-manager',
        authenticationMethod: 'api-key',
        staticApiKey: ' key ',
        disableSignup: true,
        hetznerApiToken: 'token',
        git: { ...createDefaultIntegratedOrderConfig().git, setupMode: 'empty' },
      },
    });

    expect(manager).toEqual(
      expect.objectContaining({ service: 'agenstra-manager', staticApiKey: 'key', git: { setupMode: 'empty' } }),
    );
    expect(manager['disableSignup']).toBeUndefined();
    expect(manager['hetznerApiToken']).toBeUndefined();

    const console = buildPlanOrderRequestedConfig({
      ...baseParams,
      integrated: {
        ...createDefaultIntegratedOrderConfig(),
        ...CONSOLE_STACK,
        service: 'decabill-billing',
        disableSignup: true,
        hetznerApiToken: ' token ',
      },
    });

    expect(console).toEqual(
      expect.objectContaining({ disableSignup: true, hetznerApiToken: 'token', authenticationMethod: 'users' }),
    );
    expect(console['git']).toBeUndefined();
  });

  it('sends just the service for an external stack without product fields', () => {
    expect(
      buildPlanOrderRequestedConfig({
        ...baseParams,
        integrated: { ...createDefaultIntegratedOrderConfig(), service: 'acme-stack', staticApiKey: 'x' },
      }),
    ).toEqual({ service: 'acme-stack' });
  });
});

describe('buildPlanOrderRequestedConfig for plans without provisioning', () => {
  it('sends only service none plus placement fields, never stack settings', () => {
    const integrated = {
      ...createDefaultIntegratedOrderConfig(),
      service: 'none' as const,
      authenticationMethod: 'api-key' as const,
      staticApiKey: 'secret',
      hetznerApiToken: 'token',
    };

    expect(
      buildPlanOrderRequestedConfig({
        ...baseParams,
        integrated,
        provisioningOptionKey: 'none',
        showProvisioningPicker: true,
        provisioningProvider: 'hetzner',
        hasProviderSelection: true,
        geographyFieldKey: 'region',
        provisioningLocation: ' fsn1 ',
        provisioningServerType: 'cx23',
      }),
    ).toEqual({
      service: 'none',
      provider: 'hetzner',
      region: 'fsn1',
      serverType: 'cx23',
      provisioningOptionKey: 'none',
    });
  });

  it('omits the option key when the plan offers only the bare server', () => {
    expect(
      buildPlanOrderRequestedConfig({
        ...baseParams,
        integrated: { ...createDefaultIntegratedOrderConfig(), service: 'none' },
      }),
    ).toEqual({ service: 'none' });
  });

  it('adds the chosen OS image when given', () => {
    const integrated = { ...createDefaultIntegratedOrderConfig(), service: 'none' as const };

    expect(buildPlanOrderRequestedConfig({ ...baseParams, integrated, osImage: ' ubuntu-24.04 ' })).toEqual({
      service: 'none',
      osImage: 'ubuntu-24.04',
    });
    expect(buildPlanOrderRequestedConfig({ ...baseParams, integrated, osImage: '' })).toEqual({ service: 'none' });
  });
});

describe('customer cloud account in the requested config', () => {
  it('carries the chosen account and drops an empty one', () => {
    const integrated = { ...createDefaultIntegratedOrderConfig(), service: 'none' as const };

    expect(buildPlanOrderRequestedConfig({ ...baseParams, integrated, customerCloudAccountId: ' acc-1 ' })).toEqual({
      service: 'none',
      customerCloudAccountId: 'acc-1',
    });
    expect(buildPlanOrderRequestedConfig({ ...baseParams, integrated, customerCloudAccountId: '' })).toEqual({
      service: 'none',
    });
    expect(attachCustomerCloudAccount({ customerCloudAccountId: 'old', provider: 'x' }, null)).toEqual({
      provider: 'x',
    });
  });
});
