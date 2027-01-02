import { PROVISIONING } from '@agenstra/provisioning-api';
import { type CloudProvider, cloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { defineContributor } from '@forepath/shared/backend/util-contributors';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptCloudProviders } from './register-cloud-provider';

const provider = {
  client: class {},
  credentials: [
    { key: 'ACME_TOKEN', name: 'token', label: 'Token', secret: true },
    { key: 'ACME_PROJECT', name: 'project', label: 'Project', maxLength: 64 },
  ],
  currency: 'EUR',
  defaults: { location: 'x1', serverType: 't' },
  locations: { x1: 'Example town' },
} as unknown as CloudProvider;
const registration = defineContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [cloudProvider(provider)],
});

describe('cloud providers of contributors', () => {
  it('become a place for new workspaces', () => {
    const addCloud = jest.fn();
    const get = jest.fn(() => ({ addCloud }) as never);

    acceptCloudProviders.register({ registration, get }, provider);

    expect(get).toHaveBeenCalledWith(PROVISIONING);
    expect(addCloud).toHaveBeenCalledWith('acme', 'Acme', provider);
  });

  it('have their credentials in the settings', () => {
    const { settings } = checkControllerRegistrations([registration]);

    expect(settings.map(({ key, category, type, maxLength }) => [key, category, type, maxLength])).toEqual([
      ['ACME_TOKEN', 'provisioning', 'secret', undefined],
      ['ACME_PROJECT', 'provisioning', 'string', 64],
    ]);
  });
});
