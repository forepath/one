import { ISSUER_PROFILES, type IssuerProfilesApi } from '@decabill/platform-api';
import { SIGNING_API, type SigningApi } from '@decabill/signing-api';
import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { toDataURL as qrToDataUrl } from 'qrcode';

import { BILLING_MESSAGES, billingPdfHandlebars } from '../../i18n/billing-messages';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { InvoicePdfTemplateService } from '../../services/invoice-pdf-template.service';
import {
  DocumentPartyKind,
  type DocumentEventType,
  type DocumentSignatureMethod,
  type DocumentSignerAuthMethod,
} from '../constants/document.constants';
import { loadDocumentProtocolPdfTemplate } from '../templates/document-protocol-pdf-template.loader';

import { formatSignedAt } from './document-stamp.service';

/** One signature as listed on the protocol pages. */
export interface ProtocolSignature {
  partyId: string;
  roleLabel: string;
  kind: DocumentPartyKind;
  /** Customer or employee number of account parties. */
  accountNumber?: string | null;
  name: string;
  email: string;
  signedAt: Date;
  timeZone: string;
  location?: string | null;
  method: DocumentSignatureMethod;
  authMethod: DocumentSignerAuthMethod;
  ipAddress?: string | null;
  userAgent?: string | null;
  signatureId: string;
  keyFingerprint: string;
  certificateSerial: string;
  consentVersion: string;
  uploadedByName?: string | null;
  signatureImage?: Buffer | null;
}

/** One entry of the event log. */
export interface ProtocolEvent {
  type: DocumentEventType;
  at: Date;
  partyName?: string | null;
  ipAddress?: string | null;
}

/** Everything the protocol pages show. */
export interface ProtocolInput {
  language: OutputLanguage;
  title: string;
  number: string;
  /** Printed Document ID of the final file (reserved before rendering). */
  documentIdShort: string;
  verifyUrl: string;
  contentSha256: string;
  contentPages: number;
  templateLabel?: string | null;
  buildingBlocks?: string[];
  sentAt?: Date | null;
  completedAt: Date;
  signatures: ProtocolSignature[];
  copies: Array<{ name: string; email: string }>;
  events: ProtocolEvent[];
}

/** Display name of a language in that language (`English`, `Deutsch`). */
export function languageDisplayName(language: OutputLanguage): string {
  try {
    const name = new Intl.DisplayNames([language], { type: 'language' }).of(language);

    return name ? name.charAt(0).toLocaleUpperCase(language) + name.slice(1) : language;
  } catch {
    return language;
  }
}

/**
 * Protocol pages (certificate of completion) of a signed document, in the document's language: document data with
 * the content hash and the Document ID of the final file, a QR code to the public verification page, the full
 * evidence of every signature and the event log.
 */
@Injectable()
export class DocumentProtocolService {
  private readonly template = billingPdfHandlebars.compile(loadDocumentProtocolPdfTemplate());

  constructor(
    private readonly renderer: InvoicePdfHtmlRendererService,
    @Inject(SIGNING_API) private readonly signing: SigningApi<Buffer>,
    @Optional() private readonly invoicePdfTemplate?: InvoicePdfTemplateService,
    @Optional() @Inject(ISSUER_PROFILES) private readonly issuer?: IssuerProfilesApi,
  ) {}

  async render(input: ProtocolInput): Promise<Buffer> {
    return Buffer.from(await this.renderer.renderHtmlToPdf(await this.buildHtml(input)));
  }

  /** HTML of the protocol pages (tested without a browser). */
  async buildHtml(input: ProtocolInput): Promise<string> {
    const { language } = input;
    const t = (key: string, params?: Record<string, string>) => BILLING_MESSAGES.translate(language, key, params);
    const format = outputFormatter(language);
    const issuerConfig = this.issuer?.getConfig();
    const issuer =
      issuerConfig && this.invoicePdfTemplate && issuerConfig.name
        ? { name: issuerConfig.name, lines: this.invoicePdfTemplate.buildIssuerAddress(issuerConfig, language).lines }
        : { name: issuerConfig?.name ?? '', lines: [] as string[] };
    const qrDataUri = await qrToDataUrl(input.verifyUrl, { errorCorrectionLevel: 'M', margin: 0, width: 240 });

    // The seal certificate carries the issuer name (else a neutral fallback): the key note names the same.
    issuer.name = issuer.name?.trim() || this.signing.getTenantCertificateName();

    return this.template({
      lang: language,
      branding: this.invoicePdfTemplate?.resolveBranding(true) ?? { accentColor: '#1f3a73' },
      issuer,
      documentTitle: input.title,
      number: input.number,
      documentIdShort: input.documentIdShort,
      verifyUrl: input.verifyUrl,
      qrDataUri,
      languageLabel: languageDisplayName(language),
      contentSha256: input.contentSha256,
      contentPages: input.contentPages,
      templateLabel: input.templateLabel ?? null,
      buildingBlocks: input.buildingBlocks ?? [],
      sentAt: input.sentAt ? `${format.dateTime(input.sentAt)} (UTC)` : null,
      completedAt: `${format.dateTime(input.completedAt)} (UTC)`,
      signatures: input.signatures.map((signature) => ({
        name: signature.name,
        roleLabel: signature.roleLabel,
        partyLabel: partyLabel(signature, t),
        email: signature.email,
        signedAt: formatSignedAt(language, signature.signedAt, signature.timeZone),
        location: signature.location?.trim() || null,
        method: t(`documents.protocol.method.${signature.method}`),
        authMethod: t(`documents.protocol.auth.${signature.authMethod}`),
        uploadedBy: signature.uploadedByName?.trim() || null,
        ipAddress: signature.ipAddress || '-',
        userAgent: signature.userAgent || '-',
        signatureId: signature.signatureId,
        keyFingerprint: signature.keyFingerprint,
        certificateSerial: signature.certificateSerial,
        consentVersion: signature.consentVersion,
        imageDataUri: signature.signatureImage
          ? `data:image/png;base64,${signature.signatureImage.toString('base64')}`
          : null,
      })),
      copies: input.copies,
      events: input.events.map((event) => ({
        time: `${format.dateTime(event.at)} (UTC)`,
        label: BILLING_MESSAGES.has(`documents.protocol.event.${event.type}`)
          ? t(`documents.protocol.event.${event.type}`)
          : event.type,
        party: event.partyName ?? '',
        ipAddress: event.ipAddress ?? '',
      })),
    });
  }
}

function partyLabel(signature: ProtocolSignature, t: (key: string, params?: Record<string, string>) => string): string {
  const number = signature.accountNumber?.trim();

  if (signature.kind === DocumentPartyKind.CUSTOMER) {
    return number
      ? t('documents.protocol.kind.customerNumbered', { customerNumber: number })
      : t('documents.protocol.kind.customer');
  }

  if (signature.kind === DocumentPartyKind.EMPLOYEE) {
    return number
      ? t('documents.protocol.kind.employeeNumbered', { employeeNumber: number })
      : t('documents.protocol.kind.employee');
  }

  return t('documents.protocol.kind.external');
}
