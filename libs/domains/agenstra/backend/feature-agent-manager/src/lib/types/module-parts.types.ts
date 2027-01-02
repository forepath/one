import type { ModuleMetadata, Type } from '@nestjs/common';

/** What one business area adds to the large module, until the area is a library of its own. */
export interface ModuleParts extends Pick<ModuleMetadata, 'controllers' | 'providers' | 'exports'> {
  readonly entities?: Type<unknown>[];
}
