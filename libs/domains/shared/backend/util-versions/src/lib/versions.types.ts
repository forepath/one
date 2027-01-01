import type { Request } from 'express';
import type { ObjectLiteral } from 'typeorm';

/** The version of any table, where its type does not matter. */
export interface AnyEntryVersion {
  readonly entity: new () => ObjectLiteral;
  readonly fields: readonly string[];
  readonly name: string;
  of(entry: ObjectLiteral): string;
}

export interface ProtectedOptions<TController> {
  /**
   * Returns the entry like the route that reads it, so call that method of the controller. It also checks the access:
   * somebody who may not see the entry gets its usual answer and never learns about a conflict.
   */
  current: (controller: TController, request: Request) => unknown;
  /** Id of the entry. Without it, the parameter `id` of the route. */
  id?: (request: Request) => string | undefined;
}

export interface ProtectedRoute<TController = unknown> extends ProtectedOptions<TController> {
  version: AnyEntryVersion;
}

export interface VersionedEntry {
  version: AnyEntryVersion;
  id: string;
  /** Version that the person has seen. */
  expected: string;
}
