import {
  DOCUMENT_BRANDING,
  ISSUER_PROFILES,
  type DocumentBrandingApi,
  type IssuerProfilesApi,
} from '@decabill/platform-api';
import { SIGNING_API, type SigningApi } from '@decabill/signing-api';
import { HtmlPdfRendererService } from '@forepath/shared/backend/util-html-pdf';
import { outputFormatter } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { toDataURL as qrToDataUrl } from 'qrcode';

import { DEFAULT_ACCENT_COLOR, DOCUMENT_HANDLEBARS, DOCUMENT_TEXTS } from '../../constants/document-texts.constants';
import type { ProtocolInput } from '../../types/document-protocol.types';
import { readDocumentProtocolTemplate } from '../../utils/document-templates.utils';
import { issuerAddressLines } from '../../utils/issuer-address.utils';
import { languageDisplayName, partyLabel } from '../../utils/rendering/protocol-texts.utils';
import { formatSignedAt } from '../../utils/rendering/signature-stamp.utils';

/**
 * Protocol pages (certificate of completion) of a signed document, in the document's language: document data with
 * the content hash and the Document ID of the final file, a QR code to the public verification page, the full
 * evidence of every signature and the event log.
 */
@Injectable()
export class DocumentProtocolService {
  private readonly template = DOCUMENT_HANDLEBARS.compile(readDocumentProtocolTemplate());

  constructor(
    private readonly renderer: HtmlPdfRendererService,
    @Inject(SIGNING_API) private readonly signing: SigningApi<Buffer>,
    @Optional() @Inject(DOCUMENT_BRANDING) private readonly appearance?: DocumentBrandingApi,
    @Optional() @Inject(ISSUER_PROFILES) private readonly issuer?: IssuerProfilesApi,
  ) {}

  async render(input: ProtocolInput): Promise<Buffer> {
    return Buffer.from(await this.renderer.renderHtmlToPdf(await this.buildHtml(input)));
  }

  /** HTML of the protocol pages (tested without a browser). */
  async buildHtml(input: ProtocolInput): Promise<string> {
    const { language } = input;
    const t = (key: string, params?: Record<string, string>): string => DOCUMENT_TEXTS.translate(language, key, params);
    const format = outputFormatter(language);
    const issuerConfig = this.issuer?.getConfig();
    const issuer =
      issuerConfig && issuerConfig.name
        ? { name: issuerConfig.name, lines: issuerAddressLines(issuerConfig, language) }
        : { name: issuerConfig?.name ?? '', lines: [] as string[] };
    const qrDataUri = await qrToDataUrl(input.verifyUrl, { errorCorrectionLevel: 'M', margin: 0, width: 240 });

    // The seal certificate carries the issuer name (else a neutral fallback): the key note names the same.
    issuer.name = issuer.name?.trim() || this.signing.getTenantCertificateName();

    return this.template({
      lang: language,
      branding: this.appearance?.getBranding() ?? { accentColor: DEFAULT_ACCENT_COLOR },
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
        label: DOCUMENT_TEXTS.has(`documents.protocol.event.${event.type}`)
          ? t(`documents.protocol.event.${event.type}`)
          : event.type,
        party: event.partyName ?? '',
        ipAddress: event.ipAddress ?? '',
      })),
    });
  }
}
