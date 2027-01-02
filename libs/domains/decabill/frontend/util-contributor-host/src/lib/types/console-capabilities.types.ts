import type { Signal } from '@angular/core';

/** What the server allows in this console. The values start empty and arrive with `load`. */
export interface ConsoleCapabilitiesApi {
  /** Tenant that this console belongs to. */
  readonly homeTenantId: string;
  /** Whether the signed-in person may look at other tenants. */
  readonly areGlobalViewsAllowed: Signal<boolean>;
  readonly viewableTenants: Signal<readonly string[]>;
  readonly isFileSigningEnabled: Signal<boolean>;
  load(): void;
}
