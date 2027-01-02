import { type ServiceCondition, serviceConditions } from '@forepath/decabill/backend/util-contributor-host';
import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { SERVICE_CONDITIONS } from './constants/service-conditions.constants';

export interface AddonServiceCondition extends ServiceCondition {
  /** The add-on has to be active on the service. */
  readonly moduleKey: string;
}

/** What can be wrong with a service, for the action center of staff and the tasks of customers. */
export function listServiceConditions(registrations?: RegistrationSet): AddonServiceCondition[] {
  const declared = (registrations?.contributions(serviceConditions) ?? []).flatMap(({ registration, value }) =>
    value.map((condition) => ({ ...condition, moduleKey: registration.key })),
  );

  return [...declared, ...SERVICE_CONDITIONS];
}
