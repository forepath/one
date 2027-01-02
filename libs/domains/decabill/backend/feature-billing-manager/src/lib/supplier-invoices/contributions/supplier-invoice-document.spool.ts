import {
  endWhenMissing,
  readSpoolId,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { SupplierInvoicesAdminService } from '../../services/supplier-invoices-admin.service';

/** Hands out the invoice that a supplier has sent. */
@Injectable()
export class SupplierInvoiceDocumentSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly supplierInvoices: SupplierInvoicesAdminService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const { buffer, fileName } = await endWhenMissing(
      this.supplierInvoices.downloadDocument(readSpoolId(job, 'supplierInvoiceId')),
    );

    return { output: { content: buffer, fileName: toSpoolFileName(fileName), contentType: 'application/pdf' } };
  }
}
