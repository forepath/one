import { IsolationController } from '../../controllers/isolation.controller';
import { DockerService } from '../../services/docker.service';
import { IsolationCapabilitiesService } from '../../services/isolation-capabilities.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `containers` adds to the module. */
export const CONTAINERS_PARTS: ModuleParts = {
  controllers: [IsolationController],
  providers: [IsolationCapabilitiesService, DockerService],
  exports: [DockerService],
};
