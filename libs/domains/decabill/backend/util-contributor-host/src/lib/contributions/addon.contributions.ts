import { defineContributionType, type Registration } from '@forepath/shared/backend/util-contributors';
import { type ApiToken, readApiToken, type Relation } from '@forepath/shared/shared/util-contributor-contract';

import type { AddonRequiredModule, BillingAddonModule } from '../addons/addon-module.types';

import { SAME_SERVICE } from './constants/relations.constants';

/** An add-on that customers can have with a service: `contributes: [addon(AntivirusAddon)]`. */
export const addon = defineContributionType<BillingAddonModule>({
  id: 'decabill.addon',
  validate: (module, { key }) => {
    if (!module.displayName) return 'the add-on has no name';

    return module.key === key ? null : `its key is "${module.key}" and not "${key}"`;
  },
});

/**
 * Another add-on that has to be active on the same service, by key or by its interface:
 * `requires: [onSameService(CONTAINERS_API)]`. Orders select required ones by themselves and set them up first.
 */
export function onSameService(other: string | ApiToken<unknown>): Relation {
  const api = readApiToken(other);

  return api
    ? { key: api.key, version: api.version, condition: SAME_SERVICE }
    : { key: other, condition: SAME_SERVICE };
}

/** The relations of a contributor in the form of the add-on interface. */
export function listServiceRelations(
  registration: Pick<Registration, 'requires' | 'optional'>,
): Pick<BillingAddonModule, 'requiredModules' | 'optionalModules'> {
  const modulesOf = (relations: Registration['requires'] = []): AddonRequiredModule[] =>
    relations.flatMap((relation) =>
      typeof relation !== 'string' && relation.condition === SAME_SERVICE ? [{ moduleKey: relation.key }] : [],
    );
  const requiredModules = modulesOf(registration.requires);
  const optionalModules = modulesOf(registration.optional);

  return {
    ...(requiredModules.length > 0 ? { requiredModules } : {}),
    ...(optionalModules.length > 0 ? { optionalModules } : {}),
  };
}
