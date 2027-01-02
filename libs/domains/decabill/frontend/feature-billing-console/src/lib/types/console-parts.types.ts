import type { EnvironmentProviders, Provider } from '@angular/core';
import type { Route } from '@angular/router';
import type { FunctionalEffect } from '@ngrx/effects';

/** What one area adds to the console, until it is a library of its own. */
export interface ConsoleParts {
  /** Pages of customers. */
  readonly pages?: Route[];
  /** Pages below `administration`. */
  readonly adminPages?: Route[];
  /** Pages below `cloud-accounts`. */
  readonly accountPages?: Route[];
  /** Facades and states. */
  readonly providers: (Provider | EnvironmentProviders)[];
  /** Registered together with those of the other areas, once for the console. */
  readonly effects?: Record<string, FunctionalEffect>;
}
