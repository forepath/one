import type { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import {
  CONTAINER_MANAGER_CONSOLE,
  SWARM_VOLUMES_DIALOG,
  type SwarmServerName,
  type SwarmStackVolume,
  type SwarmVolumesQuestion,
} from '@decabill/container-manager-api';
import { CONTRIBUTOR_OFFERS } from '@forepath/decabill/frontend/util-contributor-host';
import { catchError, forkJoin, from, map, of, type Observable } from 'rxjs';

/** Volumes an error of the API asks about (null: another error). */
export function questionedVolumes(error: unknown): SwarmStackVolume[] | null {
  const body = (error as HttpErrorResponse | null)?.error as { code?: string; volumes?: SwarmStackVolume[] } | null;

  return body?.code === 'CONTAINER_SWARM_VOLUME_QUESTION' && body.volumes?.length ? body.volumes : null;
}

/**
 * Local data an installation in a swarm asks about, for the volume dialog of the Containers add-on. Provided per
 * component; the dialog is open while `current` is set.
 */
@Injectable()
export class AppVolumeQuestions {
  private readonly offers = inject(CONTRIBUTOR_OFFERS);

  readonly current = signal<{ volumes: SwarmStackVolume[]; servers: SwarmServerName[] } | null>(null);

  /** Opens the dialog once it is loaded and the names of the servers are known. False: there is no dialog. */
  ask(swarmId: string, adminMode: boolean, volumes: SwarmStackVolume[]): Observable<boolean> {
    return forkJoin([
      // Without names the server stays Decabill's choice; the questions are still asked.
      from(this.serverNames(swarmId, adminMode)).pipe(catchError(() => of([]))),
      from(this.offers.findDialog(SWARM_VOLUMES_DIALOG)).pipe(catchError(() => of(null))),
    ]).pipe(
      map(([servers, dialog]) => {
        if (dialog) this.current.set({ volumes, servers });

        return dialog !== null;
      }),
    );
  }

  /** What the dialog shows (null: closed). */
  question(
    view: Pick<SwarmVolumesQuestion, 'saveLabel' | 'isSaving' | 'error' | 'confirm'>,
  ): SwarmVolumesQuestion | null {
    const current = this.current();

    return current && { ...current, ...view, close: () => this.close() };
  }

  close(): void {
    this.current.set(null);
  }

  private async serverNames(swarmId: string, adminMode: boolean): Promise<SwarmServerName[]> {
    const containers = await this.offers.find(CONTAINER_MANAGER_CONSOLE);

    return containers?.listServerNames(swarmId, adminMode) ?? [];
  }
}
