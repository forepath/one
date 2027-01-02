import { posix } from 'node:path';

import { type ComposeVariables } from '../../types/compose-storage.types';

import { resolveVariables } from './compose-variables.utils';

/** Belong to the server itself, not to the application. */
const SYSTEM_PATHS =
  /^(?:\/(?:var\/)?run\/(?:docker|containerd\/containerd|systemd\/private)\.sock|\/(?:proc|sys|dev)(?:\/.*)?|\/etc\/(?:localtime|timezone))$/;

export type Resolve = (value: string) => string;

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Path as Docker compares it: without `//`, `.` and a slash at the end. */
export function cleanPath(path: string): string {
  const clean = posix.normalize(path);

  return clean.length > 1 ? clean.replace(/\/$/, '') : clean;
}

export function isSystemPath(path: string): boolean {
  return SYSTEM_PATHS.test(cleanPath(path));
}

export function resolver(env: ComposeVariables | null): Resolve {
  if (!env) return (value) => value;

  const variables = new Map(env);

  return (value) => resolveVariables(value, variables);
}
