import {
  endWhenMissing,
  permanentSpoolError,
  readSpoolId,
  readSpoolText,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolOutput,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { InvoiceService } from '../../services/invoice.service';
import { INVOICE_DOCUMENT_VARIANTS, type InvoiceDocumentVariant } from '../constants/invoice-documents.constants';

const toPdf = (content: Buffer, name: string): SpoolOutput<Buffer> => ({
  content,
  fileName: toSpoolFileName(`${name}.pdf`),
  contentType: 'application/pdf',
});

/** Prints an invoice, its credit note or its effort report, or hands out the electronic invoice. */
@Injectable()
export class InvoiceDocumentSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly documents: InvoiceService,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const invoiceId = readSpoolId(job, 'invoiceId');
    const variant = readSpoolText(job, 'variant', INVOICE_DOCUMENT_VARIANTS) ?? 'invoice';
    const invoice = await this.invoices.findById(invoiceId);

    if (!invoice) throw permanentSpoolError('Invoice not found');

    return { output: await endWhenMissing(this.read(invoice, variant)) };
  }

  private async read(
    { id, invoiceNumber, subscriptionId }: InvoiceEntity,
    variant: InvoiceDocumentVariant,
  ): Promise<SpoolOutput<Buffer>> {
    const number = invoiceNumber ?? id;

    switch (variant) {
      case 'void':
        return toPdf(await this.documents.getVoidPdfBuffer(id, subscriptionId), `${number}-void`);
      case 'effort_report':
        return toPdf(await this.documents.getEffortReportPdfBuffer(id, subscriptionId), `effort-report-${number}`);

      case 'einvoice': {
        const { xml, fileName } = await this.documents.getStructuredEinvoice(id);

        return {
          content: Buffer.from(xml, 'utf8'),
          fileName: toSpoolFileName(fileName),
          contentType: 'application/xml; charset=utf-8',
        };
      }

      default:
        return toPdf(await this.documents.getPdfBuffer(id, subscriptionId), number);
    }
  }
}
