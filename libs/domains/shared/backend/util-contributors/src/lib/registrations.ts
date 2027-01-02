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

  /** An instance that belongs to one registration, for example the handler of a job. */
  instanceOf<T>(registration: Registration, type: Type<T>): T {
    const module = this.modules.get(registration.key);

    if (!module) throw new Error(`"${registration.key}" is not running`);

    return this.moduleRef.get(module, { strict: false }).moduleRef.get(type);
  }
}
