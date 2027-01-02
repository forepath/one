import { DOCUMENT_TERMS, type DocumentTermsApi, normalizeDocumentNote } from '@decabill/documents-api';
import type { IssuerProfile } from '@decabill/platform-api';
import type { CustomerRecord } from '@decabill/profiles-api';
import { localizeTaxNote } from '@decabill/tax-currency-api';
import { Inject, Injectable } from '@nestjs/common';
import { create } from 'xmlbuilder2';
import type { XMLBuilder } from 'xmlbuilder2/lib/interfaces';

import { EAS_VAT_SCHEME_BY_COUNTRY, type EInvoiceFormatDefinition } from '../constants/e-invoice-format.constants';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import { BILLING_MESSAGES } from '../i18n/billing-messages';

import { assertCustomerPostalAddress, resolveCustomerPostalAddress } from './customer-postal-address.util';
import type { EInvoiceDocumentOptions } from './e-invoice-document-options';
import { documentLanguageOf } from './invoice-pdf-amount.util';
import type { InvoicingPeriod } from './invoicing-period.util';

const NS_INVOICE = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
const NS_CREDIT_NOTE = 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2';
const NS_CAC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2';
const NS_CBC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2';

/**
 * UBL 2.1 Invoice / CreditNote per EN 16931 (XRechnung UBL, Peppol BIS Billing 3.0, plain EN 16931). Built from
 * the same frozen invoice data as the embedded CII. Credit notes (type 381) use the CreditNote document as Peppol
 * requires.
 */
@Injectable()
export class EInvoiceUblService {
  constructor(@Inject(DOCUMENT_TERMS) private readonly documentTerms: DocumentTermsApi) {}

  build(
    definition: EInvoiceFormatDefinition,
    invoice: InvoiceEntity,
    lineItems: InvoiceLineItemEntity[],
    issuer: IssuerProfile,
    buyer: CustomerRecord,
    purchaseOrderReference: string,
    invoicingPeriod: InvoicingPeriod,
    options: EInvoiceDocumentOptions,
  ): string {
    assertCustomerPostalAddress(buyer);

    // Generated free texts (terms, tax note) are in the document's language; codes stay codes.
    const language = documentLanguageOf(invoice);
    const taxNote = localizeTaxNote(invoice.taxNote, language)?.trim();
    const isCredit = options.typeCode === '381';
    const root = isCredit ? 'CreditNote' : 'Invoice';
    const doc = create({ version: '1.0', encoding: 'UTF-8' }).ele(isCredit ? NS_CREDIT_NOTE : NS_INVOICE, root, {
      'xmlns:cac': NS_CAC,
      'xmlns:cbc': NS_CBC,
    });
    const currency = invoice.currency;
    const cbc = (parent: XMLBuilder, name: string, value: string, attrs?: Record<string, string>): XMLBuilder =>
      parent.ele(NS_CBC, `cbc:${name}`, attrs).txt(value).up();

    cbc(doc, 'CustomizationID', definition.customizationId);

    if (definition.profileId) {
      cbc(doc, 'ProfileID', definition.profileId);
    }

    cbc(doc, 'ID', options.documentId);
    cbc(doc, 'IssueDate', options.issueDate.toISOString().slice(0, 10));

    if (!isCredit && options.includeDueDate && invoice.dueDate) {
      cbc(doc, 'DueDate', new Date(invoice.dueDate).toISOString().slice(0, 10));
    }

    cbc(
      doc,
      isCredit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode',
      options.typeCode === '325' ? '380' : options.typeCode,
    );

    const note = normalizeDocumentNote(options.note);

    if (note) {
      cbc(doc, 'Note', note);
    }

    if (taxNote) {
      cbc(doc, 'Note', taxNote);
    }

    cbc(doc, 'DocumentCurrencyCode', currency);

    if (options.taxCurrency) {
      // BT-6 VAT accounting currency, directly after BT-5.
      cbc(doc, 'TaxCurrencyCode', options.taxCurrency.code);
    }

    const buyerReference = buyer.buyerReference?.trim() || purchaseOrderReference.trim();

    cbc(doc, 'BuyerReference', buyerReference);

    const period = doc.ele(NS_CAC, 'cac:InvoicePeriod');

    cbc(period, 'StartDate', invoicingPeriod.periodStart.toISOString().slice(0, 10));
    cbc(period, 'EndDate', invoicingPeriod.periodEnd.toISOString().slice(0, 10));

    const order = doc.ele(NS_CAC, 'cac:OrderReference');

    cbc(order, 'ID', purchaseOrderReference.trim() || options.documentId);

    if (options.referencedInvoiceNumber) {
      const billing = doc.ele(NS_CAC, 'cac:BillingReference').ele(NS_CAC, 'cac:InvoiceDocumentReference');

      cbc(billing, 'ID', options.referencedInvoiceNumber);
    }

    // BT-12 contract, BG-24 supporting documents and (invoices only) BT-11 project, in the UBL sequence.
    if (options.contractReference?.trim()) {
      cbc(doc.ele(NS_CAC, 'cac:ContractDocumentReference'), 'ID', options.contractReference.trim());
    }

    for (const supporting of options.supportingDocuments ?? []) {
      const reference = doc.ele(NS_CAC, 'cac:AdditionalDocumentReference');

      cbc(reference, 'ID', supporting.id);

      if (supporting.description?.trim()) {
        cbc(reference, 'DocumentDescription', supporting.description.trim());
      }
    }

    if (!isCredit && options.projectReference?.trim()) {
      cbc(doc.ele(NS_CAC, 'cac:ProjectReference'), 'ID', options.projectReference.trim());
    }

    this.party(doc, 'cac:AccountingSupplierParty', {
      name: issuer.name,
      street: issuer.addressLine1,
      city: issuer.city,
      postalCode: issuer.postalCode,
      country: issuer.country,
      vatId: issuer.vatId,
      email: issuer.email,
      contactName: issuer.contactName,
      contactPhone: issuer.contactPhone,
      endpoint: this.endpoint(issuer.vatId, issuer.country, issuer.email),
      requireEndpoint: definition.requiresEndpoints,
    });

    const address = resolveCustomerPostalAddress(buyer)!;
    const buyerName =
      buyer.company?.trim() ||
      [buyer.firstName, buyer.lastName].filter(Boolean).join(' ').trim() ||
      BILLING_MESSAGES.translate(language, 'common.customerFallbackName');
    const buyerVat = (invoice.buyerVatId ?? buyer.vatId)?.trim() || undefined;

    this.party(doc, 'cac:AccountingCustomerParty', {
      name: buyerName,
      street: address.street,
      street2: address.streetLine2,
      city: address.city,
      postalCode: address.postalCode,
      country: address.country,
      vatId: buyerVat,
      email: buyer.email ?? undefined,
      endpoint:
        this.explicitEndpoint(buyer.einvoiceEndpoint) ??
        this.endpoint(buyerVat, address.country, buyer.email ?? undefined),
      requireEndpoint: definition.requiresEndpoints,
    });

    const delivery = doc.ele(NS_CAC, 'cac:Delivery');

    cbc(delivery, 'ActualDeliveryDate', invoicingPeriod.periodEnd.toISOString().slice(0, 10));

    const iban = (issuer.iban ?? '').replace(/\s/g, '').toUpperCase();

    if (options.includePaymentMeans && iban) {
      const means = doc.ele(NS_CAC, 'cac:PaymentMeans');

      cbc(means, 'PaymentMeansCode', '58', { name: 'SEPA credit transfer' });

      if (invoice.paymentReference) {
        cbc(means, 'PaymentID', invoice.paymentReference);
      }

      const account = means.ele(NS_CAC, 'cac:PayeeFinancialAccount');

      cbc(account, 'ID', iban);

      if (issuer.bank?.trim()) {
        cbc(account, 'Name', issuer.bank.trim());
      }

      if (issuer.bic?.trim()) {
        cbc(account.ele(NS_CAC, 'cac:FinancialInstitutionBranch'), 'ID', issuer.bic.trim().toUpperCase());
      }
    }

    const termsText =
      options.paymentTermsDescription ??
      (options.includeDocumentTerms
        ? this.documentTerms.formatPaymentTerms(invoice.paymentDueDays, language)
        : undefined);

    if (termsText) {
      cbc(doc.ele(NS_CAC, 'cac:PaymentTerms'), 'Note', termsText);
    }

    const category = String(invoice.einvoiceTaxCategoryCode ?? 'S');
    const groups = this.taxGroups(lineItems, invoice);
    const taxTotal = doc.ele(NS_CAC, 'cac:TaxTotal');

    cbc(taxTotal, 'TaxAmount', this.amount(invoice.taxTotal), { currencyID: currency });

    for (const group of groups) {
      const sub = taxTotal.ele(NS_CAC, 'cac:TaxSubtotal');

      cbc(sub, 'TaxableAmount', this.amount(group.basis), { currencyID: currency });
      cbc(sub, 'TaxAmount', this.amount(group.tax), { currencyID: currency });

      const cat = sub.ele(NS_CAC, 'cac:TaxCategory');

      cbc(cat, 'ID', category);
      cbc(cat, 'Percent', group.rate);

      if (category !== 'S' && taxNote) {
        cbc(cat, 'TaxExemptionReason', taxNote);
      }

      cbc(cat.ele(NS_CAC, 'cac:TaxScheme'), 'ID', 'VAT');
    }

    if (options.taxCurrency) {
      // BT-111: a second TaxTotal with only the VAT total in the VAT accounting currency (no subtotals).
      cbc(doc.ele(NS_CAC, 'cac:TaxTotal'), 'TaxAmount', this.amount(options.taxCurrency.taxTotal), {
        currencyID: options.taxCurrency.code,
      });
    }

    const totals = doc.ele(NS_CAC, 'cac:LegalMonetaryTotal');
    const dueCents = Math.round(Number(options.duePayableAmount) * 100);
    const grossCents = Math.round(Number(invoice.totalGross) * 100);

    cbc(totals, 'LineExtensionAmount', this.amount(invoice.subtotalNet), { currencyID: currency });
    cbc(totals, 'TaxExclusiveAmount', this.amount(invoice.subtotalNet), { currencyID: currency });
    cbc(totals, 'TaxInclusiveAmount', this.amount(invoice.totalGross), { currencyID: currency });

    if (grossCents !== dueCents) {
      cbc(totals, 'PrepaidAmount', ((grossCents - dueCents) / 100).toFixed(2), { currencyID: currency });
    }

    cbc(totals, 'PayableAmount', (dueCents / 100).toFixed(2), { currencyID: currency });

    for (const line of lineItems) {
      const el = doc.ele(NS_CAC, isCredit ? 'cac:CreditNoteLine' : 'cac:InvoiceLine');

      cbc(el, 'ID', String(line.position + 1));
      cbc(el, isCredit ? 'CreditedQuantity' : 'InvoicedQuantity', String(Number(line.quantity)), { unitCode: 'C62' });
      cbc(el, 'LineExtensionAmount', this.amount(line.lineNet), { currencyID: currency });

      const item = el.ele(NS_CAC, 'cac:Item');

      cbc(item, 'Name', (line.description || 'Item').slice(0, 255));

      const cat = item.ele(NS_CAC, 'cac:ClassifiedTaxCategory');

      cbc(cat, 'ID', category);
      cbc(cat, 'Percent', String(Number(line.taxRate)));
      cbc(cat.ele(NS_CAC, 'cac:TaxScheme'), 'ID', 'VAT');

      cbc(el.ele(NS_CAC, 'cac:Price'), 'PriceAmount', String(Number(line.unitPriceNet)), { currencyID: currency });
    }

    return doc.end({ prettyPrint: true });
  }

  private party(
    doc: XMLBuilder,
    element: string,
    p: {
      name: string;
      street: string;
      street2?: string | null;
      city: string;
      postalCode: string;
      country: string;
      vatId?: string;
      email?: string;
      contactName?: string;
      contactPhone?: string;
      endpoint?: { scheme: string; id: string } | null;
      requireEndpoint: boolean;
    },
  ): void {
    const party = doc.ele(NS_CAC, element).ele(NS_CAC, 'cac:Party');
    const cbc = (parent: XMLBuilder, name: string, value: string, attrs?: Record<string, string>): XMLBuilder =>
      parent.ele(NS_CBC, `cbc:${name}`, attrs).txt(value).up();

    if (p.endpoint) {
      cbc(party, 'EndpointID', p.endpoint.id, { schemeID: p.endpoint.scheme });
    } else if (p.requireEndpoint) {
      throw new Error(
        `An electronic address (EndpointID) is required for ${p.name}; set the customer's e-invoice endpoint`,
      );
    }

    cbc(party.ele(NS_CAC, 'cac:PartyName'), 'Name', p.name);

    const address = party.ele(NS_CAC, 'cac:PostalAddress');

    cbc(address, 'StreetName', p.street);

    if (p.street2) {
      cbc(address, 'AdditionalStreetName', p.street2);
    }

    cbc(address, 'CityName', p.city);
    cbc(address, 'PostalZone', p.postalCode);
    cbc(address.ele(NS_CAC, 'cac:Country'), 'IdentificationCode', p.country.toUpperCase());

    if (p.vatId) {
      const tax = party.ele(NS_CAC, 'cac:PartyTaxScheme');

      cbc(tax, 'CompanyID', p.vatId);
      cbc(tax.ele(NS_CAC, 'cac:TaxScheme'), 'ID', 'VAT');
    }

    cbc(party.ele(NS_CAC, 'cac:PartyLegalEntity'), 'RegistrationName', p.name);

    // BG-6 seller contact: name (BT-41), telephone (BT-42), email (BT-43), in UBL element order.
    if (p.contactName || p.contactPhone || p.email) {
      const contact = party.ele(NS_CAC, 'cac:Contact');

      if (p.contactName) {
        cbc(contact, 'Name', p.contactName);
      }

      if (p.contactPhone) {
        cbc(contact, 'Telephone', p.contactPhone);
      }

      if (p.email) {
        cbc(contact, 'ElectronicMail', p.email);
      }
    }
  }

  /** VAT-number endpoint with the country's EAS scheme, else e-mail (`EM`, XRechnung) when known. */
  private endpoint(
    vatId: string | undefined | null,
    country: string,
    email?: string | null,
  ): { scheme: string; id: string } | null {
    const scheme = EAS_VAT_SCHEME_BY_COUNTRY[(country ?? '').toUpperCase()];

    if (vatId?.trim() && scheme) {
      return { scheme, id: vatId.replace(/\s/g, '').toUpperCase() };
    }

    if (email?.trim()) {
      return { scheme: 'EM', id: email.trim() };
    }

    return null;
  }

  /** `scheme:id` set on the customer profile (e.g. `0088:4012345000009`, `0204:991-12345-67`). */
  private explicitEndpoint(value: string | null | undefined): { scheme: string; id: string } | null {
    const match = /^([0-9A-Z]{2,4}):(.{1,128})$/.exec((value ?? '').trim());

    return match ? { scheme: match[1], id: match[2] } : null;
  }

  private taxGroups(
    lineItems: InvoiceLineItemEntity[],
    invoice: InvoiceEntity,
  ): Array<{ rate: string; basis: number; tax: number }> {
    const groups = new Map<string, { rate: string; basis: number; tax: number }>();

    for (const line of lineItems) {
      const rate = String(Number(line.taxRate));
      const g = groups.get(rate) ?? { rate, basis: 0, tax: 0 };

      g.basis = Math.round((g.basis + Number(line.lineNet)) * 100) / 100;
      g.tax = Math.round((g.tax + Number(line.lineTax)) * 100) / 100;
      groups.set(rate, g);
    }

    return groups.size > 0
      ? [...groups.values()]
      : [
          {
            rate: String(Number(invoice.resolvedTaxRate ?? 0)),
            basis: Number(invoice.subtotalNet),
            tax: Number(invoice.taxTotal),
          },
        ];
  }

  private amount(value: number | string | null | undefined): string {
    return (Math.round(Number(value ?? 0) * 100) / 100).toFixed(2);
  }
}
