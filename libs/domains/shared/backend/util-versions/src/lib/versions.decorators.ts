import { applyDecorators, SetMetadata, UseInterceptors } from '@nestjs/common';
import type { ObjectLiteral } from 'typeorm';

import { ProtectedInterceptor } from './protected.interceptor';
import type { EntryVersion } from './version';
import { PROTECTED_KEY, UNPROTECTED_KEY } from './versions.constants';
import type { ProtectedOptions, ProtectedValueOptions } from './versions.types';

/** Nothing is saved if somebody else has changed the entry since the person has loaded it. */
export const Protected = <TController, T extends ObjectLiteral>(
  version: EntryVersion<T>,
  options: ProtectedOptions<TController>,
) => applyDecorators(SetMetadata(PROTECTED_KEY, { version, ...options }), UseInterceptors(ProtectedInterceptor));

/** The same for what has no row with an id of its own. The version comes from `versionOf`. */
export const ProtectedValue = <TController>(options: ProtectedValueOptions<TController>) =>
  applyDecorators(SetMetadata(PROTECTED_KEY, { value: options }), UseInterceptors(ProtectedInterceptor));

/** For a route that changes something, but cannot overwrite what somebody else has entered. Says why. */
export const Unprotected = (reason: string) => SetMetadata(UNPROTECTED_KEY, reason);
