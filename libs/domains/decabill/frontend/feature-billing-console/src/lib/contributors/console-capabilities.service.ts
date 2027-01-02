import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { ConsoleCapabilitiesApi } from '@forepath/decabill/frontend/util-contributor-host';

/** What areas and contributors may know about the abilities of the signed-in person. */
@Injectable()
export class ConsoleCapabilitiesService implements ConsoleCapabilitiesApi {
  private readonly facade = inject(BillingCapabilitiesFacade);

  readonly homeTenantId = inject<Environment>(ENVIRONMENT).billing?.tenantId?.trim() || 'default';
  readonly areGlobalViewsAllowed = toSignal(this.facade.globalViewsAllowed$, { initialValue: false });
  readonly viewableTenants = toSignal(this.facade.viewableTenants$, { initialValue: [] });
  readonly isFileSigningEnabled = toSignal(this.facade.fileSigningEnabled$, { initialValue: false });

  readonly einvoiceFormats = toSignal(this.facade.einvoiceFormats$, { initialValue: [] });
  readonly einvoiceDefaultFormat = toSignal(this.facade.einvoiceDefaultFormat$, { initialValue: null });
  readonly isPostalDeliveryAvailable = toSignal(this.facade.postalDeliveryAvailable$, { initialValue: false });
  readonly isAccountingEnabled = toSignal(this.facade.accountingEnabled$, { initialValue: false });

  load(): void {
    this.facade.loadCapabilities();
  }
}
