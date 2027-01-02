import { consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import type { ContainerManagerConsole, SwarmVolumesQuestion } from '../types/container-manager-console.types';

import { CONTAINER_MANAGER_MODULE_KEY } from './container-manager.constants';

/** What the console part offers to other add-ons. */
export const CONTAINER_MANAGER_CONSOLE = consoleOffer<ContainerManagerConsole>(CONTAINER_MANAGER_MODULE_KEY, 'console');
/** Dialog with the open questions about the volumes of a stack. */
export const SWARM_VOLUMES_DIALOG = consoleOffer<SwarmVolumesQuestion>(CONTAINER_MANAGER_MODULE_KEY, 'swarm-volumes');
