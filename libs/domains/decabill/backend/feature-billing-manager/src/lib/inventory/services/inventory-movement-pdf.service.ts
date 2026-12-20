import { getTenantIdOrDefault, outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import {
  code128Geometry,
  compressSerialNumbers,
  gtinBarcodeGeometry,
  isCode128Encodable,
  isValidGtin,
  renderBarcodeSvg,
} from '@forepath/shared/shared/util-barcode';
import { Injectable, Optional } from '@nestjs/common';

import { BILLING_MESSAGES, billingPdfHandlebars } from '../../i18n/billing-messages';
import {
  type BillingDocumentBranding,
  BillingDocumentBrandingConfigService,
  DEFAULT_DOCUMENT_BRANDING,
} from '../../services/billing-document-branding-config.service';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { StoredFileRegistryService } from '../../services/stored-file-registry.service';
import { PlatformPdfSealService } from '../../signing/services/platform-pdf-seal.service';
import { loadInventoryMovementPdfTemplate } from '../../templates/inventory-movement-pdf-template.loader';
import {
  INVENTORY_MOVEMENT_DOCUMENT,
  InventoryMovementReason,
  InventoryMovementType,
} from '../constants/inventory.constants';
import type { InventoryMovementEntity } from '../entities/inventory-movement.entity';

const TITLE_KEYS: Record<InventoryMovementType, string> = {
  [InventoryMovementType.PUTAWAY]: 'inventory.type.putaway',
  [InventoryMovementType.TRANSFER]: 'inventory.type.transfer',
  [InventoryMovementType.WITHDRAWAL]: 'inventory.type.withdrawal',
  [InventoryMovementType.LENDING]: 'inventory.type.lending',
  [InventoryMovementType.LENDING_RETURN]: 'inventory.type.lendingReturn',
};
const REASON_KEYS: Record<InventoryMovementReason, string> = {
  [InventoryMovementReason.RECEIPT]: 'inventory.reason.receipt',
  [InventoryMovementReason.RETURN]: 'inventory.reason.return',
  [InventoryMovementReason.FULFILLMENT]: 'inventory.reason.fulfillment',
  [InventoryMovementReason.CONSUMPTION]: 'inventory.reason.consumption',
  [InventoryMovementReason.DAMAGE]: 'inventory.reason.damage',
  [InventoryMovementReason.LOSS]: 'inventory.reason.loss',
  [InventoryMovementReason.CORRECTION]: 'inventory.reason.correction',
  [InventoryMovementReason.OTHER]: 'inventory.reason.other',
};
const SIGNATURE_KEYS: Record<InventoryMovementType, [string, string]> = {
  [InventoryMovementType.PUTAWAY]: ['inventory.signature.deliveredBy', 'inventory.signature.storedBy'],
  [InventoryMovementType.TRANSFER]: ['inventory.signature.pickedBy', 'inventory.signature.storedBy'],
  [InventoryMovementType.WITHDRAWAL]: ['inventory.signature.pickedBy', 'inventory.signature.receivedBy'],
  [InventoryMovementType.LENDING]: ['inventory.signature.handedOverBy', 'inventory.signature.receivedByBorrower'],
  [InventoryMovementType.LENDING_RETURN]: ['inventory.signature.returnedByBorrower', 'inventory.signature.receivedBy'],
};
const BORROWER_KIND_KEYS: Record<'customer' | 'staff', string> = {
  customer: 'inventory.borrowerKind.customer',
  staff: 'inventory.borrowerKind.staff',
};
const SOURCE_KEYS: Record<string, string> = {
  offer: 'inventory.source.offer',
  invoice: 'inventory.source.invoice',
  subscription: 'inventory.source.subscription',
};

export interface InventoryMovementPdfViewModel {
  /** Output language (frozen on the movement). */
  lang: OutputLanguage;
  title: string;
  companyName: string;
  documentNumber: string;
  dateLabel: string;
  reasonLabel: string;
  performedBy: string;
  reference: string | null;
  requestLabel: string | null;
  customerLabel: string | null;
  /** Shown under the customer name. */
  customerNumber: string | null;
  source: InventoryMovementEntity['snapshot']['source'];
  target: InventoryMovementEntity['snapshot']['target'];
  /** Shown instead of a missing location (goods receipt / issue, on loan). */
  sourcePlaceholder: string;
  sourcePlaceholderSub: string | null;
  targetPlaceholder: string;
  targetPlaceholderSub: string | null;
  borrower: {
    name: string;
    kindLabel: string;
    email: string | null;
    customerNumber: string | null;
    dueDate: string | null;
  } | null;
  /** Lending a return belongs to. */
  lendingNumber: string | null;
  /** Serial numbers, consecutive runs compressed to ranges. */
  serialNumbers: string[];
  serialCount: number;
  articleNumber: string;
  articleName: string;
  ean: string;
  quantityLabel: string;
  stockLines: Array<{ label: string; value: string }>;
  articleBarcodeSvg: string;
  eanBarcodeSvg: string | null;
  note: string | null;
  signatureLeft: string;
  signatureRight: string;
  authenticityShortSha?: string;
  /** Logo and accent color (`BILLING_DOCUMENT_*`). */
  branding: BillingDocumentBranding;
}

/**
 * Storage key of a movement document: `{putaways|transfers|withdrawals|lendings|lending-returns}/{year}/{number}.pdf`.
 */
export function buildInventoryMovementStorageKey(
  movement: Pick<InventoryMovementEntity, 'type' | 'documentNumber' | 'createdAt'>,
): string {
  const folder = INVENTORY_MOVEMENT_DOCUMENT[movement.type].folder;
  // Document numbers are generated (`PUT-2026-00001`); keep the key safe even if that ever changes.
  const fileName = movement.documentNumber.replace(/[^A-Za-z0-9._-]/g, '_');

  return `${folder}/${movement.createdAt.getUTCFullYear()}/${fileName}.pdf`;
}

function formatQuantity(language: OutputLanguage, value: number | string | null | undefined, unit: string): string {
  const numeric = Number(value ?? 0);

  return `${numeric.toLocaleString(outputFormatter(language).locale, { maximumFractionDigits: 3 })} ${unit}`;
}

/**
 * Renders, archives and signs movement documents. Files land in the File Explorer under
 * `inventory/documents/{putaways|transfers|withdrawals|lendings|lending-returns}` and are registered in `billing_stored_files` (signed and
 * stamped with a Document ID when `BILLING_FILE_SIGNING_SECRET` is set), like invoices, offers and effort reports.
 */
@Injectable()
export class InventoryMovementPdfService {
  private readonly template = billingPdfHandlebars.compile(loadInventoryMovementPdfTemplate());

  constructor(
    private readonly htmlRenderer: InvoicePdfHtmlRendererService,
    private readonly fileStorage: FileStorageService,
    private readonly storedFileRegistry: StoredFileRegistryService,
    private readonly billingIssuerConfig: BillingIssuerConfigService,
    private readonly outputLanguage: BillingOutputLanguageService,
    @Optional() private readonly brandingConfig?: BillingDocumentBrandingConfigService,
    @Optional() private readonly platformSeal?: PlatformPdfSealService,
  ) {}

  /** View model in the movement's frozen language (legacy movements without one are English). */
  buildViewModel(movement: InventoryMovementEntity, authenticityShortSha?: string): InventoryMovementPdfViewModel {
    const lang = this.outputLanguage.ofRecord(movement);
    const t = BILLING_MESSAGES.forLanguage(lang);
    const format = outputFormatter(lang);
    const { snapshot } = movement;
    const unit = snapshot.article.unit;
    const stockLines: Array<{ label: string; value: string }> = [];

    if (movement.sourceQuantityAfter !== null && movement.sourceQuantityAfter !== undefined && snapshot.source) {
      stockLines.push({
        label: t('inventory.stock.remainingIn', { compartment: snapshot.source.compartmentCode }),
        value: formatQuantity(lang, movement.sourceQuantityAfter, unit),
      });
    }

    if (movement.targetQuantityAfter !== null && movement.targetQuantityAfter !== undefined && snapshot.target) {
      stockLines.push({
        label: t('inventory.stock.nowIn', { compartment: snapshot.target.compartmentCode }),
        value: formatQuantity(lang, movement.targetQuantityAfter, unit),
      });
    }

    const ean = snapshot.article.ean;
    const request = snapshot.request;
    const lending = snapshot.lending ?? null;
    const onLoan = lending
      ? t('inventory.location.onLoanTo', { borrower: lending.borrowerName })
      : t('inventory.location.onLoan');
    const serials = movement.serialNumbers ?? [];
    const sourceKey = request ? SOURCE_KEYS[request.sourceType] : undefined;

    return {
      lang,
      title: t(TITLE_KEYS[movement.type]),
      companyName: this.billingIssuerConfig.getConfig().name,
      documentNumber: movement.documentNumber,
      dateLabel: `${format.dateTime(movement.createdAt, 'UTC')} UTC`,
      reasonLabel: movement.reason ? t(REASON_KEYS[movement.reason]) : '–',
      performedBy: snapshot.performedByEmail ?? t('inventory.performedBySystem'),
      reference: movement.reference ?? null,
      requestLabel: request ? `${sourceKey ? t(sourceKey) : request.sourceType}: ${request.reference}` : null,
      customerLabel: request?.customerName ?? request?.customerNumber ?? null,
      customerNumber: request?.customerName ? (request.customerNumber ?? null) : null,
      source: snapshot.source,
      target: snapshot.target,
      sourcePlaceholder:
        movement.type === InventoryMovementType.LENDING_RETURN ? onLoan : t('inventory.location.goodsReceipt'),
      sourcePlaceholderSub:
        movement.type === InventoryMovementType.LENDING_RETURN ? (lending?.documentNumber ?? null) : null,
      targetPlaceholder: movement.type === InventoryMovementType.LENDING ? onLoan : t('inventory.location.goodsIssue'),
      targetPlaceholderSub:
        movement.type === InventoryMovementType.LENDING && lending?.dueDate
          ? t('inventory.location.dueBack', { date: format.date(lending.dueDate) })
          : null,
      borrower: lending
        ? {
            name: lending.borrowerName,
            kindLabel: BORROWER_KIND_KEYS[lending.borrowerKind]
              ? t(BORROWER_KIND_KEYS[lending.borrowerKind])
              : lending.borrowerKind,
            email: lending.borrowerEmail,
            customerNumber: lending.borrowerCustomerNumber,
            dueDate:
              movement.type === InventoryMovementType.LENDING && lending.dueDate ? format.date(lending.dueDate) : null,
          }
        : null,
      lendingNumber: movement.type === InventoryMovementType.LENDING_RETURN ? (lending?.documentNumber ?? null) : null,
      serialNumbers: compressSerialNumbers(serials),
      serialCount: serials.length,
      articleNumber: snapshot.article.articleNumber,
      articleName: snapshot.article.name,
      ean: ean ?? '–',
      quantityLabel: formatQuantity(lang, movement.quantity, unit),
      stockLines,
      articleBarcodeSvg: isCode128Encodable(snapshot.article.articleNumber)
        ? renderBarcodeSvg(code128Geometry(snapshot.article.articleNumber), { moduleWidth: 1.5, height: 48 })
        : '',
      eanBarcodeSvg:
        ean && isValidGtin(ean) ? renderBarcodeSvg(gtinBarcodeGeometry(ean), { moduleWidth: 1.5, height: 48 }) : null,
      note: movement.note ?? null,
      signatureLeft: t(SIGNATURE_KEYS[movement.type][0]),
      signatureRight: t(SIGNATURE_KEYS[movement.type][1]),
      authenticityShortSha,
      branding: this.brandingConfig?.getBranding() ?? DEFAULT_DOCUMENT_BRANDING,
    };
  }

  /** Rendered HTML of the movement document. */
  renderHtml(movement: InventoryMovementEntity, authenticityShortSha?: string): string {
    return this.template(this.buildViewModel(movement, authenticityShortSha));
  }

  async generateAndStore(movement: InventoryMovementEntity): Promise<string> {
    const storageKey = buildInventoryMovementStorageKey(movement);
    let authenticityShortSha: string | undefined;

    if (this.storedFileRegistry.isSigningEnabled()) {
      const reserved = await this.storedFileRegistry.reserve(
        getTenantIdOrDefault(),
        FileStorageScope.inventoryDocuments,
        storageKey,
      );

      authenticityShortSha = reserved.shas.short;
    }

    const html = this.renderHtml(movement, authenticityShortSha);
    const unsealed = Buffer.from(await this.htmlRenderer.renderHtmlToPdf(html));
    const content = this.platformSeal
      ? await this.platformSeal.seal(unsealed, { tenantId: getTenantIdOrDefault() })
      : unsealed;

    await this.fileStorage.writeInventoryDocumentFile(storageKey, content);
    await this.storedFileRegistry.registerFromBuffer({
      tenantId: getTenantIdOrDefault(),
      scope: FileStorageScope.inventoryDocuments,
      storageKey,
      content,
    });

    return storageKey;
  }

  async readPdf(storageKey: string): Promise<Buffer> {
    return await this.fileStorage.readInventoryDocumentFile(storageKey);
  }
}
