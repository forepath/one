import { DockerService } from '../../services/docker.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** The area `containers` is a library of its own. Only its collected access for the areas in here is left. */
export const CONTAINERS_PARTS: ModuleParts = {
  providers: [DockerService],
  exports: [DockerService],
};
