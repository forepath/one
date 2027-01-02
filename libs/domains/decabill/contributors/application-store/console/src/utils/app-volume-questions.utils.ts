import type { HttpErrorResponse } from '@angular/common/http';
import { type SwarmStackVolume, SWARM_VOLUME_QUESTION_CODE } from '@decabill/container-manager-api';

/** Volumes an error of the API asks about (null: another error). */
export function questionedVolumes(error: unknown): SwarmStackVolume[] | null {
  const body = (error as HttpErrorResponse | null)?.error as { code?: string; volumes?: SwarmStackVolume[] } | null;

  return body?.code === SWARM_VOLUME_QUESTION_CODE && body.volumes?.length ? body.volumes : null;
}
