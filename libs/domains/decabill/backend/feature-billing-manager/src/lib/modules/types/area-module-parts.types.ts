import type { ModuleMetadata, Provider, Type } from '@nestjs/common';

/**
 * What one area adds to the billing module, until it is a library of its own. Controllers and entities are in groups,
 * because the module keeps their order: the first matching route wins.
 */
export interface AreaModuleParts {
  readonly controllers: Readonly<Record<string, Type<unknown>[]>>;
  readonly entities: Readonly<Record<string, Type<unknown>[]>>;
  readonly providers: Provider[];
  /** Providers that have to start after those of other areas. */
  readonly lateProviders?: Provider[];
  readonly exports: NonNullable<ModuleMetadata['exports']>;
}
