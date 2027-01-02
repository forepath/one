import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { InvoicesRepository } from '../../repositories/invoices.repository';
import type { InvoiceDocumentVariant } from '../constants/invoice-documents.constants';

const TITLES: Record<InvoiceDocumentVariant, string> = {
  invoice: 'Invoice',
  void: 'Credit note',
  effort_report: 'Effort report',
  einvoice: 'E-invoice',
};

/** Creates jobs that print documents of invoices. */
@Injectable()
export class InvoicePrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly invoices: InvoicesRepository,
  ) {}

  async print(invoiceId: string, variant: InvoiceDocumentVariant, adminUserId?: string): Promise<SpoolJob> {
    const invoice = await this.invoices.findById(invoiceId);

    if (!invoice) throw new NotFoundException('Invoice not found');

    return await this.output.createJob({
      kind: SpoolJobKind.INVOICE_DOCUMENT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `${TITLES[variant]} ${invoice.invoiceNumber ?? invoiceId}`,
      payload: { invoiceId, variant },
      createdByUserId: adminUserId ?? null,
    });
  }
}
