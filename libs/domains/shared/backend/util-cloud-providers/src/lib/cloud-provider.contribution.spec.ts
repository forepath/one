import {
  type CloudProvider,
  cloudCredentialSettings,
  cloudPlanInput,
  cloudProvider,
  createCloudProviderClient,
} from './cloud-provider.contribution';
import type { CloudClientOptions } from './cloud-provider.types';

class AcmeClient {
  constructor(
    readonly credentials: { token: string; project: string },
    readonly options?: CloudClientOptions,
  ) {}
}

const acme = {
  client: AcmeClient,
  credentials: [
    { key: 'ACME_TOKEN', name: 'token', label: 'Token', secret: true },
    { key: 'ACME_PROJECT', name: 'project', label: 'Project', secret: false, maxLength: 64 },
  ],
  currency: 'EUR',
  defaults: { location: 'ber', serverType: 'small' },
  locations: { ber: 'Berlin' },
} as unknown as CloudProvider;
const problem = (changes: object) => cloudProvider.validate?.({ ...acme, ...changes }, {} as never) ?? null;

describe('cloudProvider', () => {
  it('accepts a complete description and names what is missing', () => {
    expect(problem({})).toBeNull();
    expect(problem({ client: undefined })).toBe('it has no client');
    expect(problem({ credentials: [] })).toBe('it names no credentials');
    expect(problem({ credentials: [{ key: 'acme-token' }] })).toContain('"acme-token"');
    expect(problem({ defaults: { location: 'par', serverType: 'small' } })).toContain('"par"');
  });

  it('creates a client with the credentials under their names', () => {
    const client = createCloudProviderClient(
      acme,
      { ACME_TOKEN: ' secret ', ACME_PROJECT: 'p1' },
      { pollIntervalMs: 1 },
    );

    expect(client).toMatchObject({ credentials: { token: 'secret', project: 'p1' }, options: { pollIntervalMs: 1 } });
  });

  it('needs every credential and ignores the environment', () => {
    process.env['ACME_PROJECT'] = 'platform';

    expect(() => createCloudProviderClient(acme, { ACME_TOKEN: 'secret' })).toThrow('ACME_PROJECT is not set');

    delete process.env['ACME_PROJECT'];
  });

  it('describes the credentials as settings and keeps secrets secret', () => {
    expect(cloudCredentialSettings(acme, { category: 'clouds', group: 'Acme' })).toEqual([
      { category: 'clouds', group: 'Acme', key: 'ACME_TOKEN', type: 'secret', scope: 'global' },
      { category: 'clouds', group: 'Acme', key: 'ACME_PROJECT', type: 'string', scope: 'global', maxLength: 64 },
    ]);
  });

  it('takes only its own values from a plan', () => {
    const planSettings = { acmeGroupId: { input: 'securityGroupId', type: 'string', description: 'Group' } } as const;

    expect(cloudPlanInput({ planSettings }, { acmeGroupId: 'g1', subnetId: 'other' })).toEqual({
      securityGroupId: 'g1',
    });
    expect(cloudPlanInput(acme, { subnetId: 'other' })).toEqual({});
  });
});
