import { type TemplateManifest, type TemplateTarget, templateTargets } from '@forepath/decabill/shared/util-app-store';
import { ConflictException } from '@nestjs/common';

import { APP_STORE_ERROR_CODES } from '../constants/application-store.constants';

import { SwarmChangeConflict } from './swarms/swarm-change-conflict.utils';

export function conflict(code: string, message: string, details: object = {}): ConflictException {
  return new ConflictException({ statusCode: 409, error: 'Conflict', code, message, ...details });
}

/** As the check before saving answers it, for the request that came a moment later. */
export function hostnameTaken(fqdn = ''): ConflictException {
  const message = `${fqdn} is already used on this server`;

  return conflict(APP_STORE_ERROR_CODES.invalidValues, message, { issues: [{ key: 'http', message }] });
}

/** The template is made for the place it goes to. */
export function assertTarget(manifest: TemplateManifest, target: TemplateTarget): void {
  if (templateTargets(manifest).includes(target)) return;

  throw conflict(
    APP_STORE_ERROR_CODES.targetUnsupported,
    target === 'swarm'
      ? 'This version of the application cannot run in a swarm'
      : 'This version of the application only runs in a swarm',
  );
}

export function busy(): ConflictException {
  return conflict(APP_STORE_ERROR_CODES.busy, 'Another change of this application is in progress');
}

/** Another request was faster: the same answer as if it had been there before. */
export function refusedChange(error: unknown): never {
  if (!(error instanceof SwarmChangeConflict)) throw error;

  switch (error.reason) {
    case 'name_taken':
      throw conflict(
        APP_STORE_ERROR_CODES.nameTaken,
        'An application with this name is already installed in this swarm',
      );
    case 'hostname_taken':
      throw hostnameTaken(error.fqdn);
    case 'entry_changed':
      throw conflict(
        APP_STORE_ERROR_CODES.busy,
        'The server for the web addresses of the swarm was changed meanwhile: try again',
      );
    default:
      throw busy();
  }
}
