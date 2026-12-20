import { getTenantIdOrDefault, outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, Optional, Logger, NotFoundException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';

import { CustomerType } from '../../constants/customer-type.constants';
import type { CustomerProfileEntity } from '../../entities/customer-profile.entity';
import type { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { BILLING_MESSAGES, billingPdfHandlebars } from '../../i18n/billing-messages';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { InvoicePdfTemplateService } from '../../services/invoice-pdf-template.service';
import { InvoicePdfService } from '../../services/invoice-pdf.service';
import { InvoiceService } from '../../services/invoice.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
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

/** Settlement type label in a language (unknown types are printed as stored). */
function settlementLabel(language: OutputLanguage, type: string): string {
  const key = `dunning.settlement.${type}`;

  return BILLING_MESSAGES.has(key) ? BILLING_MESSAGES.translate(language, key) : type;
}

/** Legal basis of the default interest printed below the interest table (none when interest is off). */
function interestBasis(language: OutputLanguage, rule: DunningInterestRule): string | null {
  return rule === DunningInterestRule.OFF
    ? null
    : BILLING_MESSAGES.translate(language, `dunning.interestBasis.${rule}`);
}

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
  private readonly noticeTemplate = billingPdfHandlebars.compile(
    loadDunningTemplate('dunning-notice-pdf.template.html'),
  );
  private readonly caseFileTemplate = billingPdfHandlebars.compile(
    loadDunningTemplate('collection-case-file-pdf.template.html'),
  );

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
    private readonly outputLanguage: BillingOutputLanguageService,
    @Optional() private readonly platformSeal?: PlatformPdfSealService,
  ) {}

  /** Embedded platform seal (best effort) before archiving. */
  private async seal(content: Buffer, tenantId: string): Promise<Buffer> {
    return this.platformSeal ? await this.platformSeal.seal(content, { tenantId }) : content;
  }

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
    const content = await this.seal(Buffer.from(await this.htmlRenderer.renderHtmlToPdf(html)), tenantId);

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
    // Frozen on the case at handover (tenant default: the file goes to the collection agency).
    const language = this.outputLanguage.ofRecord(collectionCase);
    const t = BILLING_MESSAGES.forLanguage(language);
    const format = outputFormatter(language);
    const formatAmount = (value: number | string | null | undefined) => format.number(value, 2);
    const issuer = this.issuerConfig.getConfig();
    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const debtorView = profile
      ? this.invoiceTemplate.buildBuyerAddress(profile, invoice, language)
      : { name: t('common.customerFallbackName'), lines: [] };
    const issuerView = this.invoiceTemplate.buildIssuerAddress(issuer, language);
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
      lang: language,
      branding: this.invoiceTemplate.resolveBranding(true),
      issuer: issuerView,
      debtor: debtorView,
      debtorType:
        data.debtor.customerType === CustomerType.BUSINESS
          ? t('dunning.caseFile.debtorBusiness')
          : data.debtor.customerType === CustomerType.CONSUMER
            ? t('dunning.caseFile.debtorConsumer')
            : null,
      caseNumber: collectionCase.number,
      handedOverAt: format.date(collectionCase.handedOverAt),
      invoiceNumber: invoice.invoiceNumber ?? invoice.id,
      invoiceDate: format.date(invoice.issuedAt),
      invoiceDueDate: format.date(invoice.dueDate),
      defaultSince: dunningCase?.defaultSince ? format.date(dunningCase.defaultSince) : null,
      currency: invoice.currency,
      invoiceTotal: formatAmount(invoice.totalGross),
      principalAmount: formatAmount(collectionCase.principalAmount),
      chargesAmount: formatAmount(collectionCase.chargesAmount),
      claimTotal: formatAmount(data.claimTotal),
      notices: notices.map((notice) => ({
        number: notice.number,
        levelName: notice.levelName,
        noticeDate: format.date(notice.noticeDate),
        deadline: format.date(notice.deadline),
        sent: notice.sentAt
          ? t('dunning.caseFile.sentOn', {
              date: format.date(notice.sentAt),
              channel: t(`dunning.channel.${notice.sentVia ?? 'email'}`),
            })
          : t('dunning.caseFile.notSent'),
        totalDue: formatAmount(notice.totalDue),
      })),
      settlements: data.settlements.map((s) => ({
        date: format.date(s.date),
        type: settlementLabel(language, s.type),
        amount: formatAmount(s.amount),
      })),
      flatFeeNote: data.charges.flatFeeApplied
        ? data.currency.toUpperCase() === 'EUR'
          ? t('dunning.caseFile.flatFeeNote', { amount: format.amount(data.charges.flatFeeAmount, 'EUR') })
          : t('dunning.caseFile.flatFeeNoteConverted', {
              amount: format.amount(data.charges.flatFeeAmount, data.currency),
              eurAmount: format.amount(DUNNING_FLAT_FEE_AMOUNT, 'EUR'),
            })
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

    const pdf = await this.seal(await this.mergePdfs([Buffer.from(summary), ...attachments]), tenantId);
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
    // Frozen at issue (the customer's language); notices issued before multi-language outputs are English.
    const language = this.outputLanguage.ofRecord(notice);
    const t = BILLING_MESSAGES.forLanguage(language);
    const format = outputFormatter(language);
    const formatAmount = (value: number | string | null | undefined) => format.number(value, 2);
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
        label: t('dunning.row.invoice', { number: invoice.invoiceNumber ?? '' }).trim(),
        details: t('dunning.row.invoiceDetails', { total: format.amount(invoice.totalGross, invoice.currency) }),
        amount: formatAmount(notice.principalDue),
      },
    ];

    if (interest > 0) {
      rows.push({
        label: t('dunning.row.defaultInterest'),
        details: notice.interestDetails?.defaultSince
          ? t('dunning.row.interestSince', { date: format.date(notice.interestDetails.defaultSince) })
          : t('dunning.row.interestAccrued'),
        amount: formatAmount(interest),
      });
    }

    if (flatFee > 0) {
      rows.push({
        label: t('dunning.row.flatFee'),
        details: t('dunning.row.flatFeeDetails'),
        amount: formatAmount(flatFee),
      });
    }

    if (costReimbursements > 0) {
      rows.push({
        label: t('dunning.row.costs'),
        details: t('dunning.row.costsDetails'),
        amount: formatAmount(costReimbursements),
      });
    }

    if (chargesSettled > 0.004) {
      rows.push({ label: t('dunning.row.chargesSettled'), details: '', amount: formatAmount(-chargesSettled) });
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
      lang: language,
      branding: this.invoiceTemplate.resolveBranding(true),
      documentTitle: notice.levelName,
      issuer: this.invoiceTemplate.buildIssuerAddress(issuer, language),
      buyer: profile
        ? this.invoiceTemplate.buildBuyerAddress(profile, invoice, language)
        : { name: t('common.customerFallbackName'), lines: [] },
      noticeNumber: notice.number,
      noticeDate: format.date(notice.noticeDate),
      deadline: format.date(notice.deadline),
      invoiceNumber: invoice.invoiceNumber ?? invoice.id,
      invoiceDate: format.date(invoice.issuedAt),
      invoiceDueDate: format.date(invoice.dueDate),
      // The customer's references of the invoice, so their payables department can assign the notice.
      referenceCards: customerReferenceDisplayRows(invoice, {
        profileBuyerReference: profile?.buyerReference,
        formatDate: (isoDate) => format.date(isoDate) || isoDate,
        translate: t,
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
        from: format.date(segment.from),
        to: format.date(segment.to),
        days: segment.days,
        principal: formatAmount(segment.principal),
        rate: format.number(segment.ratePercent, 2),
        amount: formatAmount(segment.amount),
      })),
      interestBasis: notice.interestDetails ? interestBasis(language, notice.interestDetails.rule) : null,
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
