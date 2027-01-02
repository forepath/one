import { LiveModule } from '@forepath/shared/backend/util-live';
import {
  type DynamicModule,
  Inject,
  Logger,
  Module,
  type OnModuleInit,
  type Provider,
  type Type,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EntityClassOrSchema } from '@nestjs/typeorm/dist/interfaces/entity-class-or-schema.type';

import { REGISTRATION_MODULES } from './constants/registration.constants';
import type { ContributorApplication } from './contributor-application';
import { EventListeners } from './event-listeners';
import { RegistrationSet } from './registration-set';
import type { Registration } from './registration.types';
import { Registrations } from './registrations';

const APPLICATION = 'forepath.contributors.application';

/** One Nest module per registration, named after it, so that errors show whose it is. */
function moduleOf(registration: Registration): DynamicModule {
  const { key, kind, entities = [], controllers = [], providers = [], provides = [], live = [] } = registration;
  const name = `${key.replace(/(^|-)([a-z0-9])/g, (_, _dash, letter: string) => letter.toUpperCase())}${
    kind === 'area' ? 'Area' : 'Contributor'
  }Module`;

  @Module({})
  class RegistrationModule {
    constructor(readonly moduleRef: ModuleRef) {}
  }

  Object.defineProperty(RegistrationModule, 'name', { value: name });
  Inject(ModuleRef)(RegistrationModule, undefined as never, 0);

  const classes = (contributes: Registration['contributes'] = []): Type<unknown>[] =>
    contributes.flatMap(({ value }) => (typeof value === 'function' ? [value as Type<unknown>] : []));
  const known = new Set<unknown>(providers);
  const extra = [
    ...classes(registration.contributes),
    ...(registration.jobs ?? []).map(({ run }) => run),
    ...(registration.queueJobs ?? []).flatMap(({ find, run }) => (find ? [find, run] : [run])),
    ...(registration.listens ?? []).map(({ run }) => run),
    ...provides.map(({ implementation }) => implementation),
  ].filter((provider) => !known.has(provider));
  const settings = registration.settings;

  return {
    module: RegistrationModule,
    // Only the interfaces are visible to others, so a missing relation shows at once.
    global: provides.length > 0,
    imports: [
      ...(registration.imports ?? []),
      ...(entities.length > 0 ? [TypeOrmModule.forFeature([...entities] as EntityClassOrSchema[])] : []),
      ...(live.length > 0 ? [LiveModule.forArea(live, registration.imports)] : []),
    ],
    controllers: [...controllers],
    providers: [
      ...providers,
      ...new Set(extra),
      ...(settings && 'provider' in settings ? [settings.provider as Provider] : []),
      ...provides.map(({ token, implementation }) => ({ provide: token as string, useExisting: implementation })),
    ],
    exports: provides.map(({ token }) => token as string),
  };
}

/** Starts all areas and contributors and hands their contributions to the application, in the order of the relations. */
@Module({})
export class RegistrationsModule implements OnModuleInit {
  private readonly logger = new Logger('Contributors');

  constructor(
    private readonly registrations: Registrations,
    private readonly moduleRef: ModuleRef,
    @Inject(APPLICATION) private readonly application: ContributorApplication,
  ) {}

  /**
   * `imports` are modules of the application that contain what its contribution types ask for. They start before the
   * contributions are registered.
   */
  static forRoot(
    application: ContributorApplication,
    set: RegistrationSet,
    imports: NonNullable<DynamicModule['imports']> = [],
  ): DynamicModule {
    const modules = new Map(set.registrations.map((registration) => [registration.key, moduleOf(registration)]));

    return {
      module: RegistrationsModule,
      // Services of the application may ask what is registered.
      global: true,
      imports: [...imports, ...modules.values()],
      providers: [
        { provide: APPLICATION, useValue: application },
        { provide: REGISTRATION_MODULES, useValue: new Map([...modules].map(([key, { module }]) => [key, module])) },
        { provide: RegistrationSet, useValue: set },
        Registrations,
        EventListeners,
      ],
      exports: [RegistrationSet, Registrations, EventListeners],
    };
  }

  onModuleInit(): void {
    for (const { key, message } of this.registrations.set.leftOut) {
      this.logger.error(`The package "${key}" is not loaded: it ${message}`);
    }

    for (const registration of this.registrations.set.registrations) this.register(registration);
  }

  private register(registration: Registration): void {
    const host = {
      registration,
      get: <T>(token: Type<T> | string | symbol): T => this.moduleRef.get<T>(token, { strict: false }),
    };

    for (const { type: id, value } of registration.contributes ?? []) {
      const handler = this.application.accepts.find(({ type }) => type.id === id);

      if (!handler) continue;

      const isClass = typeof value === 'function';
      const instance = isClass ? this.registrations.instanceOf(registration, value as Type<unknown>) : value;
      const problem = isClass ? handler.type.validate?.(instance, registration) : null;

      if (problem) throw new Error(`The registration "${registration.key}" has a wrong ${id}: ${problem}`);

      handler.register(host, instance);
    }
  }
}
