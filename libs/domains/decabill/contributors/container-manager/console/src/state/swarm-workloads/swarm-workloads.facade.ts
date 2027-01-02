import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { ContainerSwarmsService } from '../../services/container-swarms.service';
import type {
  SwarmStackPreview,
  SwarmVolume,
  SwarmVolumeDecision,
  SwarmVolumeMove,
} from '../../types/container-swarm-volumes.types';
import type { SwarmServices, SwarmStackDetail, SwarmStackInput } from '../../types/container-swarms.types';

/** Stacks, services and volumes of a swarm. */
@Injectable()
export class SwarmWorkloadsFacade {
  private readonly service = inject(ContainerSwarmsService);

  getStack(swarmId: string, stackId: string, admin: boolean): Observable<SwarmStackDetail> {
    return this.service.getStack(swarmId, stackId, admin);
  }

  createStack(
    swarmId: string,
    input: SwarmStackInput & { name: string },
    admin: boolean,
  ): Observable<SwarmStackDetail> {
    return this.service.createStack(swarmId, input, admin);
  }

  /** Volumes of a stack as a save would treat them, without saving. */
  previewStack(
    swarmId: string,
    input: SwarmStackInput & { name: string },
    admin: boolean,
  ): Observable<SwarmStackPreview> {
    return this.service.previewStack(swarmId, input, admin);
  }

  updateStack(swarmId: string, stackId: string, input: SwarmStackInput, admin: boolean): Observable<SwarmStackDetail> {
    return this.service.updateStack(swarmId, stackId, input, admin);
  }

  redeployStack(swarmId: string, stackId: string, admin: boolean): Observable<unknown> {
    return this.service.redeployStack(swarmId, stackId, admin);
  }

  removeStack(swarmId: string, stackId: string, admin: boolean): Observable<unknown> {
    return this.service.removeStack(swarmId, stackId, admin);
  }

  volumes(swarmId: string, admin: boolean): Observable<SwarmVolume[]> {
    return this.service.volumes(swarmId, admin);
  }

  decideVolume(
    swarmId: string,
    volumeId: string,
    decision: SwarmVolumeDecision,
    admin: boolean,
  ): Observable<SwarmVolume[]> {
    return this.service.decideVolume(swarmId, volumeId, decision, admin);
  }

  moveVolume(swarmId: string, volumeId: string, move: SwarmVolumeMove, admin: boolean): Observable<SwarmVolume[]> {
    return this.service.moveVolume(swarmId, volumeId, move, admin);
  }

  /** Without `confirm` the answer (409) shows what would be deleted. */
  deleteVolume(swarmId: string, volumeId: string, admin: boolean, confirm?: string): Observable<SwarmVolume[]> {
    return this.service.deleteVolume(swarmId, volumeId, admin, confirm);
  }

  services(swarmId: string, admin: boolean): Observable<SwarmServices> {
    return this.service.services(swarmId, admin);
  }

  scale(swarmId: string, serviceId: string, replicas: number, admin: boolean): Observable<void> {
    return this.service.scale(swarmId, serviceId, replicas, admin);
  }

  restart(swarmId: string, serviceId: string, admin: boolean): Observable<void> {
    return this.service.restart(swarmId, serviceId, admin);
  }

  logs(swarmId: string, serviceId: string, admin: boolean): Observable<string[]> {
    return this.service.logs(swarmId, serviceId, admin);
  }
}
