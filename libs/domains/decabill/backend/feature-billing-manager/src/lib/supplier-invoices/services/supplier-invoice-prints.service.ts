import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';

import { SupplierInvoicesRepository } from '../../repositories/supplier-invoices.repository';

/** Creates jobs that hand out the invoices of suppliers. */
@Injectable()
export class SupplierInvoicePrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly supplierInvoices: SupplierInvoicesRepository,
  ) {}

  async print(supplierInvoiceId: string, adminUserId?: string): Promise<SpoolJob> {
    const invoice = await this.supplierInvoices.findByIdOrThrow(supplierInvoiceId);

    return await this.output.createJob({
      kind: SpoolJobKind.SUPPLIER_INVOICE_DOCUMENT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Supplier invoice ${invoice.invoiceNumber ?? supplierInvoiceId}`,
      payload: { supplierInvoiceId },
      createdByUserId: adminUserId ?? null,
    });
  }
}
