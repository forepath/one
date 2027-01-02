import {
  alertRules,
  type BillingAddonModule,
  defineDecabillContributor,
  meters,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import type { ContributionType } from '@forepath/shared/backend/util-contributors';

import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';

import { ADDON_SURFACES } from './addon-surfaces.constants';

describe('what add-ons show and measure', () => {
  const registration = defineDecabillContributor({ key: 'acme', family: 'addon', displayName: 'Acme', apiVersion: 1 });
  let registry: AddonModuleRegistryService;
  const contribute = (type: Pick<ContributionType<unknown>, 'id'>, value: unknown): void => {
    const handler = ADDON_SURFACES.find((surface) => surface.type.id === type.id);

    handler?.register({ registration, get: () => registry as never }, value as never);
  };

  beforeEach(() => {
    registry = new AddonModuleRegistryService();
    registry.register({ key: 'acme', displayName: 'Acme' } as BillingAddonModule);
  });

  it('adds every tab and rule to the add-on', () => {
    contribute(serviceTab, { id: 'one', label: 'One' });
    contribute(serviceTab, { id: 'two', label: 'Two' });
    contribute(alertRules, [{ key: 'broken' }]);

    expect(registry.get('acme')).toMatchObject({
      serviceTabs: [{ id: 'one' }, { id: 'two' }],
      alertRules: [{ key: 'broken' }],
    });
  });

  it('asks the class of the contributor, with its own fields', async () => {
    class Summary {
      private readonly version = '1.2';

      async getServiceSummary() {
        return { version: this.version };
      }
    }

    contribute(serviceSummary, new Summary());

    const ask = registry.get('acme')?.getServiceSummary;

    await expect(ask?.({} as never)).resolves.toEqual({ version: '1.2' });
  });

  it('knows the meters before they are read', () => {
    contribute(meters, { definitions: [{ key: 'traffic' }], collectMeters: async () => [] });
    expect(registry.get('acme')).toMatchObject({ meters: [{ key: 'traffic' }], collectMeters: expect.any(Function) });
  });

  it('needs no add-on for conditions', () => {
    expect(() => contribute(serviceConditions, [])).not.toThrow();
  });
});
