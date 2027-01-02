import type { BillingCapabilities, CapabilitiesSource } from '@decabill/platform-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { EInvoiceFormatConfigService } from '../services/e-invoice-format-config.service';

@Injectable()
export class InvoicesCapabilities implements CapabilitiesSource {
  constructor(private readonly moduleRef: ModuleRef) {}

  listCapabilities(): Partial<BillingCapabilities> {
    const formats = this.moduleRef.get(EInvoiceFormatConfigService, { strict: false });

    return {
      einvoiceFormats: formats.list().map(({ format, label }) => ({ format, label })),
      einvoiceDefaultFormat: formats.getDefault(),
    };
  }
}
