import type { Signal } from '@angular/core';

export interface EinvoiceFormatEntry {
  readonly format: string;
  readonly label: string;
}

/** What the server allows in this console. The values start empty and arrive with `load`. */
export interface ConsoleCapabilitiesApi {
  /** Tenant that this console belongs to. */
  readonly homeTenantId: string;
  /** Whether the signed-in person may look at other tenants. */
  readonly areGlobalViewsAllowed: Signal<boolean>;
  readonly viewableTenants: Signal<readonly string[]>;
  readonly isFileSigningEnabled: Signal<boolean>;
  /** Formats that invoices for machines can have, with their names. */
  readonly einvoiceFormats: Signal<readonly EinvoiceFormatEntry[]>;
  /** Format for customers without one of their own. */
  readonly einvoiceDefaultFormat: Signal<string | null>;
  /** Documents can be sent as letters. */
  readonly isPostalDeliveryAvailable: Signal<boolean>;
  readonly isAccountingEnabled: Signal<boolean>;
  load(): void;
}
