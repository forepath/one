import type { ContainerHostTarget } from '@decabill/container-manager-api';

import type { ComposeHostTarget } from '../../types/compose-projects.types';

/** The server behind a target that another add-on got from `getTarget`. It does not see the record of the service. */
export function toHostTarget(target: ContainerHostTarget): ComposeHostTarget {
  if (!isHostTarget(target)) throw new Error('The target of a server has to come from getTarget');

  return target;
}

function isHostTarget(target: ContainerHostTarget): target is ComposeHostTarget {
  return 'item' in target;
}
