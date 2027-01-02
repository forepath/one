import {
  deliveryTermsFromColumns,
  DOCUMENT_TERMS,
  type DocumentTermsApi,
  normalizeDocumentNote,
} from '@decabill/documents-api';
import type { IssuerProfile } from '@decabill/platform-api';
import type { CustomerRecord } from '@decabill/profiles-api';
import { localizeTaxNote } from '@decabill/tax-currency-api';
import { Inject, Injectable } from '@nestjs/common';
import { create } from 'xmlbuilder2';
import type { XMLBuilder } from 'xmlbuilder2/lib/interfaces';

import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { BILLING_MESSAGES } from '../i18n/billing-messages';

import { assertCustomerPostalAddress, resolveCustomerPostalAddress } from './customer-postal-address.util';
import type { EInvoiceDocumentOptions } from './e-invoice-document-options';
import { documentLanguageOf } from './invoice-pdf-amount.util';
import type { InvoicingPeriod } from './invoicing-period.util';

@Injectable()
export class EInvoiceXmlService {
  constructor(@Inject(DOCUMENT_TERMS) private readonly documentTerms: DocumentTermsApi) {}

  buildEn16931Xml(
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: IssuerProfile,
    buyer: CustomerRecord,
    purchaseOrderReference: string,
    invoicingPeriod: InvoicingPeriod,
    documentOptions: EInvoiceDocumentOptions,
    profile?: { guidelineId?: string; buyerReference?: string | null },
  ): string {
    // Generated free texts (terms, tax note, labels) are in the document's language; codes stay codes.
    const language = documentLanguageOf(invoice);
    const t = BILLING_MESSAGES.forLanguage(language);
    const taxNote = localizeTaxNote(invoice.taxNote, language)?.trim();
    const issueDate = documentOptions.issueDate.toISOString().slice(0, 10);
    const buyerName =
      buyer.company?.trim() ||
      [buyer.firstName, buyer.lastName].filter(Boolean).join(' ').trim() ||
      t('common.customerFallbackName');

    assertCustomerPostalAddress(buyer);
    const buyerAddress = resolveCustomerPostalAddress(buyer)!;
    const exchangedDocument = create({ version: '1.0', encoding: 'UTF-8' })
      .ele('rsm:CrossIndustryInvoice', {
        'xmlns:rsm': 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
        'xmlns:ram': 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
        'xmlns:udt': 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
      })
      .ele('rsm:ExchangedDocumentContext')
      .ele('ram:GuidelineSpecifiedDocumentContextParameter')
      .ele('ram:ID')
      .txt(profile?.guidelineId ?? 'urn:cen.eu:en16931:2017')
      .up()
      .up()
      .up()
      .ele('rsm:ExchangedDocument')
      .ele('ram:ID')
      .txt(documentOptions.documentId)
      .up()
      .ele('ram:TypeCode')
      .txt(documentOptions.typeCode)
      .up()
      .ele('ram:IssueDateTime')
      .ele('udt:DateTimeString', { format: '102' })
      .txt(issueDate.replace(/-/g, ''))
      .up()
      .up();
    const documentNote = normalizeDocumentNote(documentOptions.note);

    if (documentNote) {
      // BG-1 invoice note: BT-22 free text, without a subject code (BT-21 is optional).
      exchangedDocument.ele('ram:IncludedNote').ele('ram:Content').txt(documentNote).up().up();
    }

    const deliveryTermsNote = documentOptions.includeDocumentTerms
      ? this.documentTerms.formatDeliveryTerms(deliveryTermsFromColumns(invoice), language)
      : undefined;

    if (deliveryTermsNote) {
      // BT-21/BT-22 invoice note; UNTDID 4451 subject code AAR = terms of delivery (EN16931 has no dedicated term).
      exchangedDocument
        .ele('ram:IncludedNote')
        .ele('ram:Content')
        .txt(deliveryTermsNote)
        .up()
        .ele('ram:SubjectCode')
        .txt('AAR')
        .up()
        .up();
    }

    const doc = exchangedDocument.up().ele('rsm:SupplyChainTradeTransaction');

    for (const line of lineItems) {
      const categoryCode = String(invoice.einvoiceTaxCategoryCode ?? 'S');

      doc
        .ele('ram:IncludedSupplyChainTradeLineItem')
        .ele('ram:AssociatedDocumentLineDocument')
        .ele('ram:LineID')
        .txt(String(line.position + 1))
        .up()
        .up()
        .ele('ram:SpecifiedTradeProduct')
        .ele('ram:Name')
        .txt(line.description)
        .up()
        .up()
        .ele('ram:SpecifiedLineTradeAgreement')
        .ele('ram:NetPriceProductTradePrice')
        .ele('ram:ChargeAmount')
        .txt(this.formatPrice(line.unitPriceNet))
        .up()
        .up()
        .up()
        .ele('ram:SpecifiedLineTradeDelivery')
        .ele('ram:BilledQuantity', { unitCode: 'C62' })
        .txt(String(line.quantity))
        .up()
        .up()
        .ele('ram:SpecifiedLineTradeSettlement')
        .ele('ram:ApplicableTradeTax')
        .ele('ram:TypeCode')
        .txt('VAT')
        .up()
        .ele('ram:CategoryCode')
        .txt(categoryCode)
        .up()
        .ele('ram:RateApplicablePercent')
        .txt(String(line.taxRate))
        .up()
        .up()
        .ele('ram:SpecifiedTradeSettlementLineMonetarySummation')
        .ele('ram:LineTotalAmount')
        .txt(this.formatAmount(line.lineNet))
        .up()
        .up()
        .up()
        .up();
    }

    let agreement = doc.ele('ram:ApplicableHeaderTradeAgreement');
    const buyerReference = profile?.buyerReference?.trim();

    if (buyerReference) {
      // BT-10 buyer reference (XRechnung: Leitweg-ID) is the first child of the header trade agreement.
      agreement = agreement.ele('ram:BuyerReference').txt(buyerReference).up();
    }

    let seller = agreement.ele('ram:SellerTradeParty').ele('ram:Name').txt(issuer.name).up();

    // BG-6 seller contact (BT-41 name, BT-42 phone, BT-43 email) only when a contact is configured, so documents of
    // issuers without one stay as before. XRechnung requires it (BR-DE-2/5/6/7).
    if (issuer.contactName || issuer.contactPhone) {
      seller = seller.ele('ram:DefinedTradeContact');

      if (issuer.contactName) {
        seller = seller.ele('ram:PersonName').txt(issuer.contactName).up();
      }

      if (issuer.contactPhone) {
        seller = seller
          .ele('ram:TelephoneUniversalCommunication')
          .ele('ram:CompleteNumber')
          .txt(issuer.contactPhone)
          .up()
          .up();
      }

      if (issuer.email?.trim()) {
        seller = seller.ele('ram:EmailURIUniversalCommunication').ele('ram:URIID').txt(issuer.email.trim()).up().up();
      }

      seller = seller.up();
    }

    let chain = seller
      .ele('ram:PostalTradeAddress')
      .ele('ram:PostcodeCode')
      .txt(issuer.postalCode)
      .up()
      .ele('ram:LineOne')
      .txt(issuer.addressLine1)
      .up()
      .ele('ram:CityName')
      .txt(issuer.city)
      .up()
      .ele('ram:CountryID')
      .txt(issuer.country)
      .up()
      .up()
      .ele('ram:SpecifiedTaxRegistration')
      .ele('ram:ID', { schemeID: 'VA' })
      .txt(issuer.vatId)
      .up()
      .up()
      .up()
      .ele('ram:BuyerTradeParty')
      .ele('ram:Name')
      .txt(buyerName)
      .up()
      .ele('ram:PostalTradeAddress')
      .ele('ram:PostcodeCode')
      .txt(buyerAddress.postalCode)
      .up()
      .ele('ram:LineOne')
      .txt(buyerAddress.street)
      .up();

    if (buyerAddress.streetLine2) {
      chain = chain.ele('ram:LineTwo').txt(buyerAddress.streetLine2).up();
    }

    chain = chain
      .ele('ram:CityName')
      .txt(buyerAddress.city)
      .up()
      .ele('ram:CountryID')
      .txt(buyerAddress.country)
      .up()
      .up();

    const buyerVatId = (invoice.buyerVatId ?? buyer.vatId)?.trim();

    if (buyerVatId) {
      chain = chain.ele('ram:SpecifiedTaxRegistration').ele('ram:ID', { schemeID: 'VA' }).txt(buyerVatId).up().up();
    }

    chain = chain
      .up()
      .ele('ram:BuyerOrderReferencedDocument')
      .ele('ram:IssuerAssignedID')
      .txt(purchaseOrderReference.trim())
      .up()
      .up();

    // BT-12 contract, BG-24 supporting documents and BT-11 project, in the CII header trade agreement sequence.
    const contractReference = documentOptions.contractReference?.trim();

    if (contractReference) {
      chain = chain.ele('ram:ContractReferencedDocument').ele('ram:IssuerAssignedID').txt(contractReference).up().up();
    }

    for (const supporting of documentOptions.supportingDocuments ?? []) {
      let reference = chain
        .ele('ram:AdditionalReferencedDocument')
        .ele('ram:IssuerAssignedID')
        .txt(supporting.id)
        .up()
        .ele('ram:TypeCode')
        .txt('916')
        .up();

      if (supporting.description?.trim()) {
        reference = reference.ele('ram:Name').txt(supporting.description.trim()).up();
      }

      chain = reference.up();
    }

    const projectReference = documentOptions.projectReference?.trim();

    if (projectReference) {
      chain = chain
        .ele('ram:SpecifiedProcuringProject')
        .ele('ram:ID')
        .txt(projectReference)
        .up()
        .ele('ram:Name')
        .txt(t('terms.einvoice.projectReference'))
        .up()
        .up();
    }

    chain = chain
      .up()
      .ele('ram:ApplicableHeaderTradeDelivery')
      .ele('ram:ActualDeliverySupplyChainEvent')
      .ele('ram:OccurrenceDateTime')
      .ele('udt:DateTimeString', { format: '102' })
      .txt(this.formatDate102(invoicingPeriod.periodEnd))
      .up()
      .up()
      .up()
      .up()
      .ele('ram:ApplicableHeaderTradeSettlement');

    // BT-83 remittance information (structured creditor reference), before the currency per the CII sequence.
    if (documentOptions.includePaymentMeans && invoice.paymentReference) {
      chain = chain.ele('ram:PaymentReference').txt(invoice.paymentReference).up();
    }

    // BT-6 VAT accounting currency precedes BT-5 in the CII HeaderTradeSettlement sequence.
    if (documentOptions.taxCurrency) {
      chain = chain.ele('ram:TaxCurrencyCode').txt(documentOptions.taxCurrency.code).up();
    }

    chain = chain.ele('ram:InvoiceCurrencyCode').txt(invoice.currency).up();

    // Children follow the CII HeaderTradeSettlement sequence: payment means → tax → billing period → payment
    // terms → monetary summation → referenced invoice.
    if (documentOptions.includePaymentMeans) {
      chain = this.appendPaymentMeans(chain, issuer);
    }

    // BG-23 VAT breakdown: one group per category and rate (BR-CO-17/18); amounts from the frozen lines.
    const headerCategory = String(invoice.einvoiceTaxCategoryCode ?? 'S');
    const groups = this.taxGroups(lineItems, invoice);

    for (const group of groups) {
      let taxBlock = chain
        .ele('ram:ApplicableTradeTax')
        .ele('ram:CalculatedAmount')
        .txt(this.formatAmount(group.tax))
        .up()
        .ele('ram:TypeCode')
        .txt('VAT')
        .up();

      if (taxNote) {
        taxBlock = taxBlock.ele('ram:ExemptionReason').txt(taxNote).up();
      }

      chain = taxBlock
        .ele('ram:BasisAmount')
        .txt(this.formatAmount(group.basis))
        .up()
        .ele('ram:CategoryCode')
        .txt(headerCategory)
        .up()
        .ele('ram:RateApplicablePercent')
        .txt(group.rate)
        .up()
        .up();
    }

    chain = this.appendBillingPeriod(chain, invoicingPeriod);

    if (documentOptions.includeDocumentTerms || documentOptions.paymentTermsDescription) {
      chain = this.appendPaymentTerms(chain, invoice, documentOptions);
    }

    let summation = chain
      .ele('ram:SpecifiedTradeSettlementHeaderMonetarySummation')
      .ele('ram:LineTotalAmount')
      .txt(this.formatAmount(invoice.subtotalNet))
      .up()
      .ele('ram:TaxBasisTotalAmount')
      .txt(this.formatAmount(invoice.subtotalNet))
      .up()
      .ele('ram:TaxTotalAmount', { currencyID: invoice.currency })
      .txt(this.formatAmount(invoice.taxTotal))
      .up();

    if (documentOptions.taxCurrency) {
      // BT-111 total VAT in the VAT accounting currency: a second TaxTotalAmount right after BT-110.
      summation = summation
        .ele('ram:TaxTotalAmount', { currencyID: documentOptions.taxCurrency.code })
        .txt(this.formatAmount(documentOptions.taxCurrency.taxTotal))
        .up();
    }

    summation = summation.ele('ram:GrandTotalAmount').txt(this.formatAmount(invoice.totalGross)).up();
    // BR-CO-16: amount due = total − paid amount; promotions / earlier payments / voids reduce the amount due.
    const grandTotalCents = this.toCents(invoice.totalGross);
    const dueCents = this.toCents(documentOptions.duePayableAmount);

    if (grandTotalCents !== dueCents) {
      summation = summation
        .ele('ram:TotalPrepaidAmount')
        .txt(((grandTotalCents - dueCents) / 100).toFixed(2))
        .up();
    }

    chain = summation
      .ele('ram:DuePayableAmount')
      .txt((dueCents / 100).toFixed(2))
      .up()
      .up();

    if (documentOptions.referencedInvoiceNumber) {
      chain
        .ele('ram:InvoiceReferencedDocument')
        .ele('ram:IssuerAssignedID')
        .txt(documentOptions.referencedInvoiceNumber)
        .up()
        .up();
    }

    return doc.end({ prettyPrint: true });
  }

  private appendBillingPeriod(settlement: XMLBuilder, invoicingPeriod: InvoicingPeriod): XMLBuilder {
    return settlement
      .ele('ram:BillingSpecifiedPeriod')
      .ele('ram:StartDateTime')
      .ele('udt:DateTimeString', { format: '102' })
      .txt(this.formatDate102(invoicingPeriod.periodStart))
      .up()
      .up()
      .ele('ram:EndDateTime')
      .ele('udt:DateTimeString', { format: '102' })
      .txt(this.formatDate102(invoicingPeriod.periodEnd))
      .up()
      .up()
      .up();
  }

  /** BT-20 payment terms (+ BT-9 due date on invoices); satisfies BR-CO-25 for positive amounts due. */
  private appendPaymentTerms(
    settlement: XMLBuilder,
    invoice: InvoiceEntity,
    documentOptions: EInvoiceDocumentOptions,
  ): XMLBuilder {
    const description =
      documentOptions.paymentTermsDescription ??
      (documentOptions.includeDocumentTerms
        ? this.documentTerms.formatPaymentTerms(invoice.paymentDueDays, documentLanguageOf(invoice))
        : undefined);
    const dueDate = documentOptions.includeDueDate ? this.toDate(invoice.dueDate) : undefined;

    if (!description && !dueDate) {
      return settlement;
    }

    let terms = settlement.ele('ram:SpecifiedTradePaymentTerms');

    if (description) {
      terms = terms.ele('ram:Description').txt(description).up();
    }

    if (dueDate) {
      terms = terms
        .ele('ram:DueDateDateTime')
        .ele('udt:DateTimeString', { format: '102' })
        .txt(this.formatDate102(dueDate))
        .up()
        .up();
    }

    return terms.up();
  }

  private toDate(value: Date | string | null | undefined): Date | undefined {
    if (!value) {
      return undefined;
    }

    const date = value instanceof Date ? value : new Date(value);

    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  /** VAT groups (rate → basis / tax) from the invoice lines; a document without lines gets one header group. */
  taxGroups(
    lineItems: InvoiceLineItemEntity[],
    invoice: InvoiceEntity,
  ): Array<{ rate: string; basis: number; tax: number }> {
    const groups = new Map<string, { rate: string; basis: number; tax: number }>();

    for (const line of lineItems) {
      const rate = String(Number(line.taxRate));
      const group = groups.get(rate) ?? { rate, basis: 0, tax: 0 };

      group.basis = (this.toCents(group.basis) + this.toCents(line.lineNet)) / 100;
      group.tax = (this.toCents(group.tax) + this.toCents(line.lineTax)) / 100;
      groups.set(rate, group);
    }

    if (groups.size === 0) {
      const rate = invoice.resolvedTaxRate != null ? String(Number(invoice.resolvedTaxRate)) : '0';

      return [{ rate, basis: Number(invoice.subtotalNet), tax: Number(invoice.taxTotal) }];
    }

    return [...groups.values()];
  }

  /** Monetary amounts: exactly two decimals (BR-DEC-*). */
  private formatAmount(value: number | string | null | undefined): string {
    return (this.toCents(value) / 100).toFixed(2);
  }

  /** Unit prices (BT-146) may carry more decimals; strip trailing zeros of the decimal(12,4) column. */
  private formatPrice(value: number | string | null | undefined): string {
    const parsed = Number(value ?? 0);

    return String(Number.isFinite(parsed) ? parsed : 0);
  }

  private toCents(value: number | string | null | undefined): number {
    const parsed = Number(value ?? 0);

    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
  }

  private formatDate102(date: Date): string {
    return date.toISOString().slice(0, 10).replace(/-/g, '');
  }

  private appendPaymentMeans(settlement: XMLBuilder, issuer: IssuerProfile): XMLBuilder {
    const iban = this.normalizeIban(issuer.iban);

    if (!iban) {
      return settlement;
    }

    let paymentMeans = settlement.ele('ram:SpecifiedTradeSettlementPaymentMeans');

    paymentMeans = paymentMeans.ele('ram:TypeCode').txt('58').up();
    paymentMeans = paymentMeans.ele('ram:Information').txt('SEPA credit transfer').up();

    let account = paymentMeans.ele('ram:PayeePartyCreditorFinancialAccount');

    account = account.ele('ram:IBANID').txt(iban).up();

    const bankName = issuer.bank?.trim();

    if (bankName) {
      account = account.ele('ram:AccountName').txt(bankName).up();
    }

    paymentMeans = account.up();

    const bic = issuer.bic?.trim().toUpperCase();

    if (bic) {
      paymentMeans = paymentMeans
        .ele('ram:PayeeSpecifiedCreditorFinancialInstitution')
        .ele('ram:BICID')
        .txt(bic)
        .up()
        .up();
    }

    return paymentMeans.up();
  }

  private normalizeIban(iban: string | undefined): string | undefined {
    if (!iban?.trim()) {
      return undefined;
    }

    return iban.replace(/\s+/g, '').toUpperCase();
  }
}
