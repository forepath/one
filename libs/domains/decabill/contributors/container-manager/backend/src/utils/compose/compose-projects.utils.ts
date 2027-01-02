import { shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import { COMPOSE_FILE_MAX_BYTES } from '../../constants/compose-files.constants';
import {
  COMPOSE_BASE_DIRECTORY,
  COMPOSE_PROJECT_NAME_PATTERN,
  ENV_FILE_MAX_BYTES,
} from '../../constants/compose-projects.constants';
import type { ComposeLocation } from '../../types/compose-projects.types';

import { ComposeTooLargeError } from './compose-too-large-error.utils';

/** Absolute host paths of compose files and directories (no spaces, quotes or `..`). */
const HOST_PATH_PATTERN = /^\/[A-Za-z0-9._@+/-]{1,500}$/;

/** Sizes as they are read from a server and accepted from users. */
export function assertComposeFileSizes(files: { composeYaml: string; env: string }): void {
  if (Buffer.byteLength(files.composeYaml) > COMPOSE_FILE_MAX_BYTES) throw new ComposeTooLargeError();

  if (Buffer.byteLength(files.env) > ENV_FILE_MAX_BYTES) {
    throw new ComposeTooLargeError('The .env file is larger than 64 KiB');
  }
}

export function isComposeProjectName(name: string): boolean {
  return COMPOSE_PROJECT_NAME_PATTERN.test(name);
}

export function isSafeHostPath(path: string): boolean {
  return HOST_PATH_PATTERN.test(path) && !path.split('/').includes('..');
}

/** Directory of a new project. */
export function managedComposeDirectory(name: string): string {
  return `${COMPOSE_BASE_DIRECTORY}/${name}`;
}

/** Project location from one `docker compose ls --format json` entry (null when unusable). */
export function parseComposeLsEntry(entry: Record<string, unknown>): ComposeLocation | null {
  const name = typeof entry['Name'] === 'string' ? entry['Name'] : '';
  const configFiles = String(entry['ConfigFiles'] ?? '')
    .split(',')
    .map((file) => file.trim())
    .filter(Boolean);

  if (!isComposeProjectName(name) || configFiles.length === 0 || !configFiles.every(isSafeHostPath)) {
    return null;
  }

  return { name, directory: configFiles[0]!.replace(/\/[^/]+$/, '') || '/', configFiles };
}

/** `docker compose` with the project's name, directory and files. */
export function composeCommand(location: ComposeLocation, files: readonly string[] = location.configFiles): string {
  return [
    'docker compose',
    `-p ${shellQuote(location.name)}`,
    `--project-directory ${shellQuote(location.directory)}`,
    ...files.map((file) => `-f ${shellQuote(file)}`),
  ].join(' ');
}
