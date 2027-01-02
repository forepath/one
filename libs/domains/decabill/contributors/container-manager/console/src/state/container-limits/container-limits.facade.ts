import { inject, Injectable } from '@angular/core';
import { NO_RESOURCE_LIMITS } from '@forepath/decabill/frontend/ui-server-resources';
import { map, type Observable, of } from 'rxjs';

import { ContainerManagerService } from '../../services/container-manager.service';
import { ContainerSwarmsService } from '../../services/container-swarms.service';
import type { ContainerLimitsTarget } from '../../types/container-limits.types';
import type { ComposeServiceLimits, ContainerLimits } from '../../types/container-swarms.types';

/** Limits of containers, wherever they are set. */
@Injectable()
export class ContainerLimitsFacade {
  private readonly containers = inject(ContainerManagerService);
  private readonly swarms = inject(ContainerSwarmsService);

  /** The limits of a container are known already, those of a project or a stack are read from its file. */
  load(target: ContainerLimitsTarget, admin: boolean): Observable<ComposeServiceLimits[]> {
    switch (target.kind) {
      case 'container':
        return of([
          {
            service: target.container.name,
            replicas: 1,
            dynamic: false,
            ...(target.container.limits ?? NO_RESOURCE_LIMITS),
          },
        ]);
      case 'compose':
        return this.containers
          .getComposeLimits(target.subscriptionId, target.itemId, target.name, admin)
          .pipe(map(({ services }) => services));
      case 'stack':
        return this.swarms.getStack(target.swarmId, target.stackId, admin).pipe(map(({ limits }) => limits));
    }
  }

  save(target: ContainerLimitsTarget, changed: Record<string, ContainerLimits>, admin: boolean): Observable<unknown> {
    switch (target.kind) {
      case 'container':
        return this.containers.updateContainerLimits(
          target.subscriptionId,
          target.itemId,
          target.container.id,
          changed[target.container.name] as ContainerLimits,
          admin,
        );
      case 'compose':
        return this.containers.updateComposeLimits(target.subscriptionId, target.itemId, target.name, changed, admin);
      case 'stack':
        return this.swarms.updateStackLimits(target.swarmId, target.stackId, changed, admin);
    }
  }
}
