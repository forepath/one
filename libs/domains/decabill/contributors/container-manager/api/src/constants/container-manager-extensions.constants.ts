import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { ContainerProjectOwners } from '../types/container-projects.types';

import { CONTAINER_MANAGER_MODULE_KEY } from './container-manager.constants';

/**
 * An add-on that deploys projects says which of its owners still exist. Projects of add-ons that do not say so are
 * never treated as left over.
 */
export const CONTAINER_PROJECT_OWNERS = extensionPoint<ContainerProjectOwners>(
  CONTAINER_MANAGER_MODULE_KEY,
  'project-owners',
);
