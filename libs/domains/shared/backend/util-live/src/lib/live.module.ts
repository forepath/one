import { type DynamicModule, Inject, Module, type OnModuleInit, type Provider } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { LiveBusService } from './live-bus.service';
import { LiveChangesSubscriber } from './live-changes.subscriber';
import { LiveRegistry } from './live-registry.service';
import { LIVE_MODULE_OPTIONS } from './live.constants';
import { LiveService } from './live.service';
import type { LiveDefinition, LiveModuleOptions } from './live.types';

const LIVE_AREAS = Symbol('LIVE_AREAS');

@Module({})
export class LiveModule {
  /** Once per application, in every process: workers also change data. */
  static forRoot(options: LiveModuleOptions): DynamicModule {
    return {
      module: LiveModule,
      global: true,
      providers: [
        { provide: LIVE_MODULE_OPTIONS, useValue: options },
        LiveBusService,
        LiveChangesSubscriber,
        LiveRegistry,
        LiveService,
      ],
      exports: [LIVE_MODULE_OPTIONS, LiveBusService, LiveRegistry, LiveService],
    };
  }

  /** In the module of an area. The read rules may use what `imports` provides. */
  static forArea(
    definitions: readonly LiveDefinition[],
    imports: NonNullable<DynamicModule['imports']> = [],
    providers: Provider[] = [],
  ): DynamicModule {
    return {
      module: LiveAreaModule,
      imports,
      providers: [
        ...providers,
        ...new Set(definitions.map(({ access }) => access)),
        { provide: LIVE_AREAS, useValue: definitions },
      ],
    };
  }
}

@Module({})
export class LiveAreaModule implements OnModuleInit {
  constructor(
    private readonly registry: LiveRegistry,
    private readonly moduleRef: ModuleRef,
    @Inject(LIVE_AREAS) private readonly definitions: readonly LiveDefinition[],
  ) {}

  onModuleInit(): void {
    for (const definition of this.definitions) {
      this.registry.register(definition, this.moduleRef.get(definition.access));
    }
  }
}
