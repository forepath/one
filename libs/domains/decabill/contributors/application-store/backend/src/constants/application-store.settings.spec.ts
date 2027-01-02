import { parseTrustedKeys } from '../utils/app-store-signature.utils';

import { DEFAULT_REPOSITORY_PUBLIC_KEYS } from './application-store.constants';
import { APP_STORE_SETTINGS } from './application-store.settings';

const { values, definitions } = APP_STORE_SETTINGS;

describe('settings of the Application Store', () => {
  const environment = { ...process.env };

  beforeEach(() => {
    for (const { env } of APP_STORE_SETTINGS.variables) delete process.env[env];
  });

  afterEach(() => {
    process.env = { ...environment };
  });

  it('shows these to administrators, and only these', () => {
    expect(definitions.map(({ key, scope, restartRequired }) => [key, scope, !!restartRequired])).toEqual([
      ['BILLING_APP_STORE_REPOSITORY_URL', 'tenant', false],
      ['BILLING_APP_STORE_REPOSITORY_REF', 'tenant', false],
      ['BILLING_APP_STORE_PUBLIC_KEYS', 'tenant', false],
      ['BILLING_APP_STORE_REFRESH_MINUTES', 'tenant', false],
      ['BILLING_APP_STORE_RECONCILE_INTERVAL', 'tenant', true],
      ['BILLING_APP_STORE_COLLECT_INTERVAL', 'tenant', true],
      ['BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE', 'tenant', false],
      ['BILLING_APP_STORE_ALLOW_INSECURE_SOURCES', 'tenant', false],
    ]);
  });

  it('has these defaults', () => {
    expect({ ...values }).toEqual({
      repositoryUrl: 'https://github.com/forepath/application-templates.git',
      repositoryRef: 'main',
      publicKeys: DEFAULT_REPOSITORY_PUBLIC_KEYS,
      refreshMinutes: 360,
      reconcileIntervalMs: 30_000,
      collectIntervalMs: 300_000,
      maxInstallationsPerService: 25,
      allowInsecureSources: false,
      sshPrivateKey: '',
      sshKnownHosts: '',
      acmeEmail: '',
      executablePath: undefined,
    });
  });

  it('defaults to the key of the official templates', () => {
    expect(parseTrustedKeys(values.publicKeys).keys).toHaveLength(1);
  });

  it('uses the configured keys instead (escaped newlines allowed), also an explicit empty value', () => {
    process.env['BILLING_APP_STORE_PUBLIC_KEYS'] = '-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----';
    expect(values.publicKeys).toBe('-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----');
    process.env['BILLING_APP_STORE_PUBLIC_KEYS'] = '';
    expect(values.publicKeys).toBe('');
  });

  it('keeps numbers inside their limits and replaces what cannot be used', () => {
    Object.assign(process.env, {
      BILLING_APP_STORE_REFRESH_MINUTES: '1',
      BILLING_APP_STORE_RECONCILE_INTERVAL: '99999999',
      BILLING_APP_STORE_COLLECT_INTERVAL: 'soon',
      BILLING_APP_STORE_REPOSITORY_REF: 'a..b',
      BILLING_APP_STORE_ALLOW_INSECURE_SOURCES: ' TRUE ',
      LETS_ENCRYPT_EMAIL: 'not an email',
    });
    expect(values).toMatchObject({
      refreshMinutes: 5,
      reconcileIntervalMs: 3_600_000,
      collectIntervalMs: 300_000,
      repositoryRef: 'main',
      allowInsecureSources: true,
      acmeEmail: '',
    });
    process.env['LETS_ENCRYPT_EMAIL'] = ' ops@example.com ';
    expect(values.acmeEmail).toBe('ops@example.com');
  });
});
