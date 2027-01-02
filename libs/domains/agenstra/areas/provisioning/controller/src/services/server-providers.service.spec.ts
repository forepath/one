import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { resolveProviderLocationLabel } from '@forepath/shared/backend/util-provisioning-geography';
import { Logger } from '@nestjs/common';

import { createProvider } from '../testing/provisioning-provider.testing';

import { ServerProvidersService } from './server-providers.service';

const CLOUD = {
  client: class {},
  credentials: [{ key: 'ACME_TOKEN', name: 'token', label: 'Token', secret: true }],
  currency: 'EUR',
  defaults: { location: 'x1', serverType: 't' },
  locations: { x1: 'Example town' },
} as unknown as CloudProvider;

describe('ServerProvidersService', () => {
  let providers: ServerProvidersService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    providers = new ServerProvidersService({} as never);
  });

  afterEach(() => {
    delete process.env['ACME_TOKEN'];
    jest.restoreAllMocks();
  });

  it('offers a cloud of a contributor as soon as its credentials are complete', () => {
    providers.addCloud('acme', 'Acme', CLOUD);

    expect(providers.findByType('acme')?.getDisplayName()).toBe('Acme');
    expect(resolveProviderLocationLabel('acme', 'x1')).toBe('Example town');
    expect(providers.listOffered()).toEqual([]);

    process.env['ACME_TOKEN'] = 'token';
    expect(providers.getOffered('acme')).toBe(providers.findByType('acme'));
  });

  it('leaves the provider of an installed package in place', () => {
    const installed = createProvider({ type: 'acme' });

    providers.add(installed);
    providers.addCloud('acme', 'Acme', CLOUD);

    expect(providers.findByType('acme')).toBe(installed);
  });

  it('takes the last one of two installed packages, and says so', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const [first, second] = [createProvider({ type: 'acme' }), createProvider({ type: 'acme' })];

    providers.add(first);
    providers.add(second);

    expect(providers.findByType('acme')).toBe(second);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("'acme' is already registered"));
  });

  it('counts providers that say nothing about their credentials as complete', () => {
    const silent = createProvider({ type: 'silent' });

    providers.add(silent);
    providers.add(createProvider({ type: 'incomplete', isConfigured: () => false }));

    expect(providers.listOffered()).toEqual([silent]);
  });

  it('names the providers that can be used instead', () => {
    for (const type of ['one', 'two']) providers.add(createProvider({ type }));

    expect(() => providers.getOffered('three')).toThrow(
      "Provider type 'three' is not available. Available types: one, two",
    );
    expect(providers.findByType('three')).toBeNull();
  });
});
