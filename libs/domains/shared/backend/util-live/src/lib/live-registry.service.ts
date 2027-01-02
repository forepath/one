import { Injectable } from '@nestjs/common';

import type { LiveAccess, LiveDefinition } from './live.types';

export interface RegisteredLiveArea {
  readonly definition: LiveDefinition;
  readonly access: LiveAccess;
}

/** All live areas of the application, including those of contributors. */
@Injectable()
export class LiveRegistry {
  private readonly areas = new Map<string, RegisteredLiveArea>();

  register(definition: LiveDefinition, access: LiveAccess): void {
    const existing = this.areas.get(definition.area);

    if (existing && existing.definition !== definition) {
      throw new Error(`The live area "${definition.area}" is declared twice`);
    }

    this.areas.set(definition.area, { definition, access });
  }

  find(area: string): RegisteredLiveArea | undefined {
    return this.areas.get(area);
  }

  definitions(): LiveDefinition[] {
    return [...this.areas.values()].map(({ definition }) => definition);
  }
}
