import type { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, of, tap, type Observable } from 'rxjs';

import type { SwarmStackVolume } from '../container-manager/swarms/container-swarm-volumes.types';
import { ContainerSwarmsService } from '../container-manager/swarms/container-swarms.service';
import type { SwarmNode } from '../container-manager/swarms/container-swarms.types';

/** Volumes an error of the API asks about (null: another error). */
export function questionedVolumes(error: unknown): SwarmStackVolume[] | null {
  const body = (error as HttpErrorResponse | null)?.error as { code?: string; volumes?: SwarmStackVolume[] } | null;

  return body?.code === 'CONTAINER_SWARM_VOLUME_QUESTION' && body.volumes?.length ? body.volumes : null;
}

/**
 * Local data an installation in a swarm asks about, for the volume dialog of the swarm's stacks. Provided per
 * component; the dialog is open while `current` is set.
 */
@Injectable()
export class AppVolumeQuestions {
  private readonly swarms = inject(ContainerSwarmsService);

  readonly current = signal<{ volumes: SwarmStackVolume[]; nodes: SwarmNode[] } | null>(null);

  /** Opens the dialog once the names of the servers are known. */
  ask(swarmId: string, adminMode: boolean, volumes: SwarmStackVolume[]): Observable<void> {
    return this.swarms.get(swarmId, adminMode).pipe(
      map(({ nodes }) => nodes),
      // Without names the server stays Decabill's choice; the questions are still asked.
      catchError(() => of<SwarmNode[]>([])),
      tap((nodes) => this.current.set({ volumes, nodes })),
      map(() => undefined),
    );
  }

  close(): void {
    this.current.set(null);
  }
}
