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

/** For what has no row with an id of its own, such as a setting that nobody has changed yet. */
export interface ProtectedValueOptions<TController> extends Pick<ProtectedOptions<TController>, 'current'> {
  /** Names the value for the lock. Throws the usual error if the person may not change it. */
  key: (controller: TController, request: Request) => string;
  /** The version as it is saved now, always read from the database. */
  version: (controller: TController, request: Request) => Promise<string>;
}

/** What a route declares, in one of both ways. */
export type ProtectedDeclaration = ProtectedRoute | { value: ProtectedValueOptions<unknown> };

export interface VersionedValue {
  /** The same for everybody who changes the same value. */
  key: string;
  /** Version that the person has seen. */
  expected: string;
}

export interface VersionedEntry {
  version: AnyEntryVersion;
  id: string;
  /** Version that the person has seen. */
  expected: string;
}
