import { inflateSync } from 'zlib';

import { normalizeCurrency, isKnownCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';

import type {
  SupplierInvoiceParsePreviewLineDto,
  SupplierInvoiceParsePreviewResponseDto,
} from '../dto/supplier-invoice.dto';
import { normalizeCustomerReference } from '../utils/customer-reference.utils';

/** Largest document the parser accepts (same as the supplier invoice upload limit). */
export const E_INVOICE_PARSE_MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** Embedded file streams inspected per PDF (a Factur-X / ZUGFeRD PDF has one or a few). */
export const E_INVOICE_PARSE_MAX_EMBEDDED_STREAMS = 20;
/** Largest decompressed embedded file (decompression bomb guard; real e-invoice XML is far smaller). */
export const E_INVOICE_PARSE_MAX_INFLATED_BYTES = 5 * 1024 * 1024;

/**
 * Decoded bytes of an embedded file stream: unfiltered or FlateDecode only (inflated with an output cap). Streams with
 * other filters are skipped (`null`); e-invoice attachments are Flate-compressed or stored as is.
 */
function decodeEmbeddedFileStream(stream: PDFRawStream): Buffer | null {
  const filter = stream.dict.get(PDFName.of('Filter'));
  // PDFName instances are interned: identity comparison as in pdf-lib's own decoder.
  const filters = filter === undefined ? [] : filter instanceof PDFArray ? filter.asArray() : [filter];

  if (filters.length === 0) {
    return stream.contents.length <= E_INVOICE_PARSE_MAX_INFLATED_BYTES ? Buffer.from(stream.contents) : null;
  }

  if (filters.length !== 1 || filters[0] !== PDFName.of('FlateDecode')) {
    return null;
  }

  return inflateSync(stream.contents, { maxOutputLength: E_INVOICE_PARSE_MAX_INFLATED_BYTES });
}

@Injectable()
export class EInvoiceInboundParseService {
  async parseDocument(buffer: Buffer, mimeType?: string): Promise<SupplierInvoiceParsePreviewResponseDto> {
    const warnings: string[] = [];

    if (buffer.length > E_INVOICE_PARSE_MAX_INPUT_BYTES) {
      throw new BadRequestException(
        `Document is too large to parse (at most ${E_INVOICE_PARSE_MAX_INPUT_BYTES / (1024 * 1024)} MiB)`,
      );
    }

    let xml: string | null = null;

    if (mimeType?.includes('xml')) {
      xml = buffer.toString('utf8');
    } else if (mimeType?.includes('pdf') || this.looksLikePdf(buffer)) {
      xml = await this.extractXmlFromPdf(buffer, warnings);
    } else {
      const asText = buffer.toString('utf8');

      if (asText.includes('CrossIndustryInvoice') || asText.trimStart().startsWith('<?xml')) {
        xml = asText;
      } else {
        warnings.push('Unsupported file type; expected PDF with embedded e-invoice or XML');
      }
    }

    if (!xml) {
      return { lineItems: [], warnings: warnings.length ? warnings : ['No e-invoice XML found in document'] };
    }

    return this.parseEn16931Xml(xml, warnings);
  }

  private looksLikePdf(buffer: Buffer): boolean {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }

  private async extractXmlFromPdf(buffer: Buffer, warnings: string[]): Promise<string | null> {
    try {
      const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false });
      const embeddedFileType = PDFName.of('EmbeddedFile');
      let scanned = 0;

      // ZUGFeRD / Factur-X / XRechnung attach the XML as an embedded file stream (referenced from the
      // EmbeddedFiles name tree and /AF). Streams are usually Flate-compressed, so decode before reading: bounded
      // (stream count, inflated size) so a crafted PDF cannot exhaust memory or CPU.
      for (const [, object] of pdfDoc.context.enumerateIndirectObjects()) {
        if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of('Type')) !== embeddedFileType) {
          continue;
        }

        if (++scanned > E_INVOICE_PARSE_MAX_EMBEDDED_STREAMS) {
          warnings.push('Too many embedded files in PDF; only the first ones were checked');
          break;
        }

        let decoded: Buffer | null;

        try {
          decoded = decodeEmbeddedFileStream(object);
        } catch {
          warnings.push('Skipped an embedded file that could not be decompressed within the size limit');
          continue;
        }

        const text = decoded?.toString('utf8');

        if (text?.includes('CrossIndustryInvoice')) {
          return text;
        }
      }
    } catch {
      warnings.push('Could not read PDF attachments via pdf-lib');
    }

    const raw = buffer.toString('latin1');
    const xmlStart = raw.indexOf('<rsm:CrossIndustryInvoice');

    if (xmlStart >= 0) {
      const xmlEnd = raw.indexOf('</rsm:CrossIndustryInvoice>', xmlStart);

      if (xmlEnd >= 0) {
        return raw.slice(xmlStart, xmlEnd + '</rsm:CrossIndustryInvoice>'.length);
      }
    }

    const genericStart = raw.indexOf('<?xml');

    if (genericStart >= 0 && raw.includes('CrossIndustryInvoice', genericStart)) {
      return raw.slice(genericStart);
    }

    warnings.push('No embedded ZUGFeRD/Factur-X XML found in PDF');

    return null;
  }

  private parseEn16931Xml(xml: string, warnings: string[]): SupplierInvoiceParsePreviewResponseDto {
    const issueDate = this.extractTagValue(xml, 'IssueDateTime') ?? this.extractDate102(xml);
    const dueDate = this.extractDueDate(xml);
    const currency = normalizeCurrency(this.extractAttribute(xml, 'currencyID'));

    if (!isKnownCurrency(currency)) {
      // Never store an unknown code: amounts could not be formatted, converted or posted.
      throw new BadRequestException(
        `Unsupported currency "${currency}" in e-invoice: only known ISO 4217 currency codes can be imported`,
      );
    }

    const lineItems = this.extractLineItems(xml, warnings);
    const subtotalNet = this.extractAmount(xml, 'TaxBasisTotalAmount');
    const taxTotal = this.extractAmount(xml, 'TaxTotalAmount');
    const totalGross = this.extractAmount(xml, 'GrandTotalAmount') ?? this.extractAmount(xml, 'DuePayableAmount');

    if (lineItems.length === 0) {
      warnings.push('No line items could be extracted from e-invoice XML');
    }

    return {
      // Document references of the supplier invoice: its number (BT-1), our references (BT-10 / BT-13) and the contract
      // (BT-12); prefilled, the admin confirms them.
      invoiceNumber: this.extractReference(this.extractBlock(xml, 'rsm:ExchangedDocument'), 'ID'),
      buyerReference: this.extractReference(xml, 'BuyerReference'),
      orderReference: this.extractReference(
        this.extractBlock(xml, 'ram:BuyerOrderReferencedDocument'),
        'IssuerAssignedID',
      ),
      contractReference: this.extractReference(
        this.extractBlock(xml, 'ram:ContractReferencedDocument'),
        'IssuerAssignedID',
      ),
      issueDate: issueDate ? this.normalizeDate(issueDate) : null,
      dueDate: dueDate ? this.normalizeDate(dueDate) : null,
      currency,
      subtotalNet,
      taxTotal,
      totalGross,
      lineItems,
      warnings,
    };
  }

  private extractLineItems(xml: string, warnings: string[]): SupplierInvoiceParsePreviewLineDto[] {
    const blocks =
      xml.match(/<ram:IncludedSupplyChainTradeLineItem[\s\S]*?<\/ram:IncludedSupplyChainTradeLineItem>/g) ?? [];
    const items: SupplierInvoiceParsePreviewLineDto[] = [];

    for (const block of blocks) {
      const description =
        this.extractTagValue(block, 'Name') ?? this.extractTagValue(block, 'Description') ?? 'Line item';
      const quantity = this.parseNumber(this.extractTagValue(block, 'BilledQuantity')) ?? 1;
      const unitPriceNet =
        this.parseNumber(this.extractTagValue(block, 'ChargeAmount')) ?? this.extractAmount(block, 'LineTotalAmount');
      const taxRate = this.parseNumber(this.extractTagValue(block, 'RateApplicablePercent'));
      const lineNet = this.extractAmount(block, 'LineTotalAmount');
      const lineGross = lineNet != null && taxRate != null ? lineNet * (1 + taxRate / 100) : undefined;
      const lineTax = lineNet != null && lineGross != null ? lineGross - lineNet : undefined;

      if (unitPriceNet == null) {
        warnings.push(`Skipped line item without unit price: ${description}`);
        continue;
      }

      items.push({
        description,
        quantity,
        unitPriceNet,
        taxRate: taxRate ?? undefined,
        lineNet: lineNet ?? undefined,
        lineTax: lineTax ?? undefined,
        lineGross: lineGross ?? undefined,
      });
    }

    return items;
  }

  /** First `<tag>…</tag>` element (namespace prefix included in `tag`); null when absent. */
  private extractBlock(xml: string, tag: string): string | null {
    // The tag must end at `>` or whitespace (`<rsm:ExchangedDocument` must not match `<rsm:ExchangedDocumentContext`).
    const start = xml.search(new RegExp(`<${tag.replace(':', '\\:')}[\\s>]`));

    if (start < 0) {
      return null;
    }

    const end = xml.indexOf(`</${tag}>`, start);

    return end < 0 ? null : xml.slice(start, end + tag.length + 3);
  }

  /** Text of a reference element, XML entities decoded, normalized to a single line of at most 64 characters. */
  private extractReference(xml: string | null, tag: string): string | null {
    if (!xml) {
      return null;
    }

    const pattern = new RegExp(`<(?:ram:)?${tag}(?:\\s[^>]*)?>([^<]{1,512})<`, 'i');
    const raw = xml.match(pattern)?.[1];

    if (!raw) {
      return null;
    }

    const decoded = raw
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');

    return normalizeCustomerReference(decoded);
  }

  private extractTagValue(xml: string, tag: string): string | null {
    const pattern = new RegExp(`<(?:ram:|udt:)?${tag}[^>]*>([^<]+)<`, 'i');
    const match = xml.match(pattern);

    return match?.[1]?.trim() ?? null;
  }

  private extractAttribute(xml: string, attribute: string): string | null {
    const pattern = new RegExp(`${attribute}="([^"]+)"`, 'i');
    const match = xml.match(pattern);

    return match?.[1]?.trim() ?? null;
  }

  private extractAmount(xml: string, tag: string): number | null {
    const pattern = new RegExp(`<(?:ram:)?${tag}[^>]*>([^<]+)<`, 'i');
    const match = xml.match(pattern);

    return this.parseNumber(match?.[1]);
  }

  private extractDate102(xml: string): string | null {
    const match = xml.match(/format="102"[^>]*>(\d{8})</);

    if (!match?.[1]) {
      return null;
    }

    const raw = match[1];

    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  }

  private extractDueDate(xml: string): string | null {
    const dueBlock = xml.match(/<ram:SpecifiedTradePaymentTerms[\s\S]*?<\/ram:SpecifiedTradePaymentTerms>/i)?.[0];

    if (!dueBlock) {
      return null;
    }

    return this.extractDate102(dueBlock) ?? this.extractTagValue(dueBlock, 'DueDateDateTime');
  }

  private normalizeDate(value: string): string {
    if (/^\d{8}$/.test(value)) {
      return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
    }

    return value.slice(0, 10);
  }

  private parseNumber(value: string | null | undefined): number | null {
    if (value == null || value.trim() === '') {
      return null;
    }

    const parsed = Number(value.replace(',', '.'));

    return Number.isFinite(parsed) ? parsed : null;
  }
}
