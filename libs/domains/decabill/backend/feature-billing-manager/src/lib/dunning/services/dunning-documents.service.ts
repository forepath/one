import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as Handlebars from 'handlebars';
import { PDFDocument } from 'pdf-lib';

import { CustomerType } from '../../constants/customer-type.constants';
import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import type { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { formatAmount, formatDate } from '../../services/invoice-pdf-amount.util';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { InvoicePdfTemplateService } from '../../services/invoice-pdf-template.service';
import { InvoicePdfService } from '../../services/invoice-pdf.service';
import { InvoiceService } from '../../services/invoice.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { customerReferenceDisplayRows } from '../../utils/customer-reference.utils';
import { buildEpcQrDataUri } from '../../utils/epc-qr.util';
import { formatPaymentReference } from '../../utils/payment-reference.util';
import { DUNNING_FLAT_FEE_AMOUNT, DunningInterestRule } from '../constants/dunning.constants';
import type { CollectionCaseEntity } from '../entities/collection-case.entity';
import type { DunningCaseEntity } from '../entities/dunning-case.entity';
import type { DunningNoticeEntity } from '../entities/dunning-notice.entity';
import { DunningNoticesRepository } from '../repositories/dunning.repositories';
import { buildCollectionCaseStorageKey, buildDunningNoticeStorageKey } from '../utils/dunning-storage.util';
import { loadDunningTemplate } from '../utils/dunning-template.loader';

const INTEREST_BASIS: Record<DunningInterestRule, string | null> = {
  [DunningInterestRule.OFF]: null,
  [DunningInterestRule.DE_BGB_288]:
    'Default interest under § 288 BGB: base rate (§ 247 BGB) plus 5 percentage points (consumers) or 9 percentage points (businesses), actual days / 365.',
  [DunningInterestRule.EU_LATE_PAYMENT]:
    'Statutory interest for late payment (Directive 2011/7/EU): ECB reference rate plus 8 percentage points, actual days / 365.',
  [DunningInterestRule.FIXED]: 'Agreed default interest rate, actual days / 365.',
};
const SETTLEMENT_LABELS: Record<string, string> = {
  payment: 'Payment',
  payment_reversal: 'Payment reversal',
  credit: 'Credit',
  refund: 'Refund',
  write_off: 'Write-off',
  discount: 'Cash discount',
  credit_transfer_in: 'Customer credit applied',
  credit_transfer_out: 'Credit moved to another invoice',
  default_interest: 'Default interest collected',
  dunning_charge: 'Dunning charges collected',
};

/** Data handed to collection providers (also stored as the case's JSON export). */
export interface CollectionCaseData {
  caseNumber: string;
  handedOverAt: string;
  currency: string;
  creditor: { name: string; vatId: string; email: string | null; address: string[] };
  debtor: {
    customerType: string | null;
    company: string | null;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    vatId: string | null;
    address: string[];
    country: string | null;
  };
  invoice: {
    number: string | null;
    issueDate: string | null;
    dueDate: string | null;
    totalGross: number;
    outstanding: number;
    paymentReference: string | null;
  };
  defaultSince: string | null;
  charges: { open: number; flatFeeApplied: boolean; flatFeeAmount: number };
  claimTotal: number;
  notices: Array<{
    number: string;
    level: number;
    levelName: string;
    noticeDate: string;
    deadline: string;
    sentAt: string | null;
    sentVia: string | null;
    totalDue: number;
  }>;
  settlements: Array<{ date: string; type: string; amount: number }>;
}

/**
 * Documents of dunning and collection: notice PDFs (`customer/dunning`) and collection case files (`customer/collections`:
 * summary PDF with the invoice and all notices appended, plus a JSON export). Every file goes through the signed
 * stored-file registry like invoices, so it appears in the admin file manager and can be verified.
 */
@Injectable()
export class DunningDocumentsService {
  private readonly logger = new Logger(DunningDocumentsService.name);
  private readonly noticeTemplate = Handlebars.compile(loadDunningTemplate('dunning-notice-pdf.template.html'));
  private readonly caseFileTemplate = Handlebars.compile(loadDunningTemplate('collection-case-file-pdf.template.html'));

  constructor(
    private readonly invoiceTemplate: InvoicePdfTemplateService,
    private readonly htmlRenderer: InvoicePdfHtmlRendererService,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    private readonly issuerConfig: BillingIssuerConfigService,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly noticesRepository: DunningNoticesRepository,
    private readonly invoiceService: InvoiceService,
    private readonly invoicePdfService: InvoicePdfService,
  ) {}

  /** Stored PDF of a notice; generated on first use (also after a failed generation at issue time). */
  async ensureNoticePdf(
    notice: DunningNoticeEntity,
    context: { invoice: InvoiceEntity; dunningCase: DunningCaseEntity },
  ): Promise<string> {
    if (notice.pdfStorageKey) {
      return notice.pdfStorageKey;
    }

    const storageKey = buildDunningNoticeStorageKey(notice);
    const tenantId = getTenantIdOrDefault();
    let authenticityShortSha: string | undefined;

    if (this.storedFileRegistry.isSigningEnabled()) {
      authenticityShortSha = (
        await this.storedFileRegistry.reserve(tenantId, FileStorageScope.customerDunning, storageKey)
      ).shas.short;
    }

    const html = this.noticeTemplate(await this.buildNoticeViewModel(notice, context, authenticityShortSha));
    const content = Buffer.from(await this.htmlRenderer.renderHtmlToPdf(html));

    await this.fileStorage.writeFile(FileStorageScope.customerDunning, storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.customerDunning,
      storageKey,
      content,
    });
    await this.noticesRepository.update(notice.id, { pdfStorageKey: storageKey });
    notice.pdfStorageKey = storageKey;

    return storageKey;
  }

  async readNoticePdf(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readFile(FileStorageScope.customerDunning, storageKey);
  }

  async readCollectionFile(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readFile(FileStorageScope.customerCollections, storageKey);
  }

  /**
   * Builds and stores the case file of a handover: summary PDF + invoice PDF + every notice PDF (one file) and the
   * JSON export. Returns both storage keys and the data.
   */
  async buildCaseFile(params: {
    collectionCase: CollectionCaseEntity;
    invoice: InvoiceEntity;
    dunningCase: DunningCaseEntity | null;
    notices: DunningNoticeEntity[];
    settlements: DocumentSettlementEntity[];
  }): Promise<{ pdfKey: string; jsonKey: string; data: CollectionCaseData; pdf: Buffer }> {
    const { collectionCase, invoice, dunningCase, notices, settlements } = params;
    const issuer = this.issuerConfig.getConfig();
    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const debtorView = profile
      ? this.invoiceTemplate.buildBuyerAddress(profile, invoice)
      : { name: 'Customer', lines: [] };
    const issuerView = this.invoiceTemplate.buildIssuerAddress(issuer);
    const data = this.buildCaseData({
      collectionCase,
      invoice,
      dunningCase,
      notices,
      settlements,
      profile,
      issuerView,
    });
    const tenantId = getTenantIdOrDefault();
    const pdfKey = buildCollectionCaseStorageKey(collectionCase, 'pdf');
    const jsonKey = buildCollectionCaseStorageKey(collectionCase, 'json');
    let authenticityShortSha: string | undefined;

    if (this.storedFileRegistry.isSigningEnabled()) {
      authenticityShortSha = (
        await this.storedFileRegistry.reserve(tenantId, FileStorageScope.customerCollections, pdfKey)
      ).shas.short;
    }

    const summaryHtml = this.caseFileTemplate({
      branding: this.invoiceTemplate.resolveBranding(true),
      issuer: issuerView,
      debtor: debtorView,
      debtorType:
        data.debtor.customerType === CustomerType.BUSINESS
          ? 'Business customer'
          : data.debtor.customerType === CustomerType.CONSUMER
            ? 'Consumer'
            : null,
      caseNumber: collectionCase.number,
      handedOverAt: formatDate(collectionCase.handedOverAt),
      invoiceNumber: invoice.invoiceNumber ?? invoice.id,
      invoiceDate: formatDate(invoice.issuedAt),
      invoiceDueDate: formatDate(invoice.dueDate),
      defaultSince: dunningCase?.defaultSince ? formatDate(dunningCase.defaultSince) : null,
      currency: invoice.currency,
      invoiceTotal: formatAmount(invoice.totalGross),
      principalAmount: formatAmount(collectionCase.principalAmount),
      chargesAmount: formatAmount(collectionCase.chargesAmount),
      claimTotal: formatAmount(data.claimTotal),
      notices: notices.map((notice) => ({
        number: notice.number,
        levelName: notice.levelName,
        noticeDate: formatDate(notice.noticeDate),
        deadline: formatDate(notice.deadline),
        sent: notice.sentAt ? `${formatDate(notice.sentAt)} (${notice.sentVia ?? 'email'})` : 'not sent',
        totalDue: formatAmount(notice.totalDue),
      })),
      settlements: data.settlements.map((s) => ({
        date: formatDate(s.date),
        type: SETTLEMENT_LABELS[s.type] ?? s.type,
        amount: formatAmount(s.amount),
      })),
      flatFeeNote: data.charges.flatFeeApplied
        ? data.currency.toUpperCase() === 'EUR'
          ? `The flat fee of ${formatAmount(data.charges.flatFeeAmount)} EUR (§ 288 (5) BGB) is to be offset against the costs of legal pursuit.`
          : `The flat fee of ${formatAmount(data.charges.flatFeeAmount)} ${data.currency} (equivalent of ${formatAmount(DUNNING_FLAT_FEE_AMOUNT)} EUR, § 288 (5) BGB) is to be offset against the costs of legal pursuit.`
        : null,
      authenticityShortSha,
    });
    const summary = await this.htmlRenderer.renderHtmlToPdf(summaryHtml);
    const attachments: Buffer[] = [];

    try {
      attachments.push(await this.invoicePdfService.readPdf(await this.invoiceService.getStoredPdfKey(invoice)));
    } catch (error) {
      this.logger.warn(`Case file ${collectionCase.number}: invoice PDF unavailable (${(error as Error).message})`);
    }

    for (const notice of notices) {
      if (notice.pdfStorageKey) {
        try {
          attachments.push(await this.readNoticePdf(notice.pdfStorageKey));
        } catch {
          this.logger.warn(`Case file ${collectionCase.number}: notice ${notice.number} unavailable`);
        }
      }
    }

    const pdf = await this.mergePdfs([Buffer.from(summary), ...attachments]);
    const json = Buffer.from(JSON.stringify(data, null, 2), 'utf-8');

    await this.fileStorage.writeFile(FileStorageScope.customerCollections, pdfKey, pdf);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.customerCollections,
      storageKey: pdfKey,
      content: pdf,
    });
    await this.fileStorage.writeFile(FileStorageScope.customerCollections, jsonKey, json);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.customerCollections,
      storageKey: jsonKey,
      content: json,
    });

    return { pdfKey, jsonKey, data, pdf };
  }

  private buildCaseData(params: {
    collectionCase: CollectionCaseEntity;
    invoice: InvoiceEntity;
    dunningCase: DunningCaseEntity | null;
    notices: DunningNoticeEntity[];
    settlements: DocumentSettlementEntity[];
    profile: CustomerProfileEntity | null;
    issuerView: { name: string; lines: string[]; vatId?: string; email?: string };
  }): CollectionCaseData {
    const { collectionCase, invoice, dunningCase, notices, settlements, profile, issuerView } = params;
    const debtorLines = profile
      ? [profile.addressLine1, profile.addressLine2, [profile.postalCode, profile.city].filter(Boolean).join(' ')]
          .map((line) => (line ?? '').trim())
          .filter(Boolean)
      : [];

    return {
      caseNumber: collectionCase.number,
      handedOverAt: new Date(collectionCase.handedOverAt).toISOString(),
      currency: invoice.currency,
      creditor: {
        name: issuerView.name,
        vatId: issuerView.vatId ?? '',
        email: issuerView.email ?? null,
        address: issuerView.lines,
      },
      debtor: {
        customerType: dunningCase?.customerType ?? invoice.buyerCustomerType ?? profile?.customerType ?? null,
        company: profile?.company?.trim() || null,
        firstName: profile?.firstName?.trim() || null,
        lastName: profile?.lastName?.trim() || null,
        email: profile?.email?.trim() || null,
        vatId: (invoice.buyerVatId ?? profile?.vatId)?.trim() || null,
        address: debtorLines,
        country: profile?.country ?? null,
      },
      invoice: {
        number: invoice.invoiceNumber ?? null,
        issueDate: invoice.issuedAt ? new Date(invoice.issuedAt).toISOString().slice(0, 10) : null,
        dueDate: invoice.dueDate ? String(invoice.dueDate).slice(0, 10) : null,
        totalGross: Number(invoice.totalGross),
        outstanding: Number(collectionCase.principalAmount),
        paymentReference: invoice.paymentReference ?? null,
      },
      defaultSince: dunningCase?.defaultSince ?? null,
      charges: {
        open: Number(collectionCase.chargesAmount),
        flatFeeApplied: dunningCase?.flatFeeApplied ?? false,
        // In the invoice currency as charged on the notice (a EUR flat fee converted at the notice date).
        flatFeeAmount: dunningCase?.flatFeeApplied
          ? Math.round(notices.reduce((sum, n) => sum + Number(n.flatFeeAmount ?? 0), 0) * 100) / 100 ||
            DUNNING_FLAT_FEE_AMOUNT
          : 0,
      },
      claimTotal:
        Math.round((Number(collectionCase.principalAmount) + Number(collectionCase.chargesAmount)) * 100) / 100,
      notices: notices.map((notice) => ({
        number: notice.number,
        level: notice.level,
        levelName: notice.levelName,
        noticeDate: notice.noticeDate,
        deadline: notice.deadline,
        sentAt: notice.sentAt ? new Date(notice.sentAt).toISOString() : null,
        sentVia: notice.sentVia ?? null,
        totalDue: Number(notice.totalDue),
      })),
      settlements: settlements.map((s) => ({
        date: new Date(s.occurredAt).toISOString(),
        type: s.type,
        amount: Number(s.amount),
      })),
    };
  }

  private async buildNoticeViewModel(
    notice: DunningNoticeEntity,
    context: { invoice: InvoiceEntity; dunningCase: DunningCaseEntity },
    authenticityShortSha?: string,
  ): Promise<Record<string, unknown>> {
    const { invoice } = context;
    const issuer = this.issuerConfig.getConfig();
    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const notices = await this.noticesRepository.findByCaseId(notice.caseId);
    const upToThis = notices.filter((n) => n.level <= notice.level);
    const costReimbursements = upToThis.reduce((sum, n) => sum + Number(n.feesAmount), 0);
    const flatFee = upToThis.reduce((sum, n) => sum + Number(n.flatFeeAmount), 0);
    const interest = Number(notice.interestAmount);
    const chargesOpen = Number(notice.chargesOpen);
    const chargesSettled = Math.round((interest + costReimbursements + flatFee - chargesOpen) * 100) / 100;
    const rows: Array<{ label: string; details: string; amount: string }> = [
      {
        label: `Invoice ${invoice.invoiceNumber ?? ''}`.trim(),
        details: `Invoice total ${formatAmount(invoice.totalGross)} ${invoice.currency}, outstanding`,
        amount: formatAmount(notice.principalDue),
      },
    ];

    if (interest > 0) {
      rows.push({
        label: 'Default interest',
        details: notice.interestDetails?.defaultSince
          ? `Since ${formatDate(notice.interestDetails.defaultSince)}`
          : 'Accrued',
        amount: formatAmount(interest),
      });
    }

    if (flatFee > 0) {
      rows.push({
        label: 'Flat fee (§ 288 (5) BGB)',
        details: 'Business debtors in default',
        amount: formatAmount(flatFee),
      });
    }

    if (costReimbursements > 0) {
      rows.push({
        label: 'Dunning costs',
        details: 'Documented material and postage costs',
        amount: formatAmount(costReimbursements),
      });
    }

    if (chargesSettled > 0.004) {
      rows.push({ label: 'Charges paid or waived', details: '', amount: `-${formatAmount(chargesSettled)}` });
    }

    const basePayment = this.invoiceTemplate.buildPaymentDetails(issuer);
    const paymentDetails =
      basePayment && invoice.paymentReference
        ? { ...basePayment, paymentReference: formatPaymentReference(invoice.paymentReference) }
        : basePayment;
    const epcQrDataUri = paymentDetails
      ? buildEpcQrDataUri({
          beneficiaryName: issuer.name,
          iban: issuer.iban,
          bic: issuer.bic,
          currency: invoice.currency,
          amount: notice.totalDue,
          remittanceText: `${invoice.invoiceNumber ?? ''} ${notice.number}`.trim(),
        })
      : undefined;

    return {
      branding: this.invoiceTemplate.resolveBranding(true),
      documentTitle: notice.levelName,
      issuer: this.invoiceTemplate.buildIssuerAddress(issuer),
      buyer: profile ? this.invoiceTemplate.buildBuyerAddress(profile, invoice) : { name: 'Customer', lines: [] },
      noticeNumber: notice.number,
      noticeDate: formatDate(notice.noticeDate),
      deadline: formatDate(notice.deadline),
      invoiceNumber: invoice.invoiceNumber ?? invoice.id,
      invoiceDate: formatDate(invoice.issuedAt),
      invoiceDueDate: formatDate(invoice.dueDate),
      // The customer's references of the invoice, so their payables department can assign the notice.
      referenceCards: customerReferenceDisplayRows(invoice, {
        profileBuyerReference: profile?.buyerReference,
        formatDate: (isoDate) => formatDate(isoDate) ?? isoDate,
      }),
      introText: notice.introText,
      closingText: notice.closingText,
      rows,
      currency: invoice.currency,
      principalDue: formatAmount(notice.principalDue),
      chargesOpen: formatAmount(chargesOpen),
      showCharges: chargesOpen > 0,
      totalDue: formatAmount(notice.totalDue),
      interestSegments: (notice.interestDetails?.segments ?? []).map((segment) => ({
        from: formatDate(segment.from),
        to: formatDate(segment.to),
        days: segment.days,
        principal: formatAmount(segment.principal),
        rate: segment.ratePercent.toFixed(2),
        amount: formatAmount(segment.amount),
      })),
      interestBasis: notice.interestDetails ? INTEREST_BASIS[notice.interestDetails.rule] : null,
      paymentDetails,
      epcQrDataUri,
      authenticityShortSha,
    };
  }

  private async mergePdfs(parts: Buffer[]): Promise<Buffer> {
    const merged = await PDFDocument.create();

    for (const part of parts) {
      const source = await PDFDocument.load(part, { updateMetadata: false });
      const pages = await merged.copyPages(source, source.getPageIndices());

      pages.forEach((page) => merged.addPage(page));
    }

    return Buffer.from(await merged.save());
  }

  /** Throws 404 when the notice has no stored PDF and none can be generated. */
  assertPdf(notice: DunningNoticeEntity): string {
    if (!notice.pdfStorageKey) {
      throw new NotFoundException('The notice document is not available yet');
    }

    return notice.pdfStorageKey;
  }
}
