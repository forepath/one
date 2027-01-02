import type { EnvironmentProviders, Provider } from '@angular/core';
import type { Route } from '@angular/router';
import type { FunctionalEffect } from '@ngrx/effects';

/** What one business area adds to the console, until the area is a library of its own. */
export interface ConsoleParts {
  readonly pages?: Route[];
  /** Pages below `connections`, one tab each. */
  readonly connections?: Route[];
  /** Pages that come after those of all other areas. */
  readonly lastPages?: Route[];
  /** Facades and states. */
  readonly providers: (Provider | EnvironmentProviders)[];
  readonly effects?: Record<string, FunctionalEffect>;
}
