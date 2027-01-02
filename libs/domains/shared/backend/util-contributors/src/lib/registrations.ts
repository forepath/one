import type { ExtensionPoint } from '@forepath/shared/shared/util-contributor-contract';
import { Inject, Injectable, type Type } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { REGISTRATION_MODULES } from './constants/registration.constants';
import { RegistrationSet } from './registration-set';
import type { Registration } from './registration.types';

/** Which areas and contributors run, and access to their classes for the application. */
@Injectable()
export class Registrations {
  constructor(
    readonly set: RegistrationSet,
    private readonly moduleRef: ModuleRef,
    @Inject(REGISTRATION_MODULES) private readonly modules: ReadonlyMap<string, Type<{ moduleRef: ModuleRef }>>,
  ) {}

  /**
   * What was added to an extension point, with who brings it, in the order of the start. Classes are instances that
   * belong to their registration. Only after the start, so not in constructors.
   */
  contributions<T>({ id }: ExtensionPoint<T>): { registration: Registration; value: T }[] {
    return this.set.registrations.flatMap((registration) =>
      (registration.contributes ?? [])
        .filter(({ type }) => type === id)
        .map(({ value }) => ({
          registration,
          value: typeof value === 'function' ? this.instanceOf(registration, value as Type<T>) : (value as T),
        })),
    );
  }

  /** An instance that belongs to one registration, for example the handler of a job. */
  instanceOf<T>(registration: Registration, type: Type<T>): T {
    const module = this.modules.get(registration.key);

    if (!module) throw new Error(`"${registration.key}" is not running`);

    return this.moduleRef.get(module, { strict: false }).moduleRef.get(type);
  }
}
