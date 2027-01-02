import { createHash } from 'node:crypto';

import {
  POSTAL_LETTER_REASON_MAX_LENGTH,
  PostalLetterStatus,
  type PostalLetterWebhookEvent,
  type PostalProvider,
  PostalProviderError,
  type SendPostalLetterParams,
  type SendPostalLetterResult,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable, Logger } from '@nestjs/common';
import {
  ApiRequestor,
  buildJsonApi,
  FileUpload,
  OAuth,
  verifyWebhookSignature,
  type LetterAttributes,
} from 'pingen2-sdk-js';

import { PINGEN_NAME, PINGEN_PROVIDER_TYPE } from '../constants/pingen.constants';
import { PINGEN_SETTINGS } from '../constants/pingen.settings';
import type { PingenAccount } from '../types/pingen.types';
import { describePingenError, isRetryablePingenError } from '../utils/pingen-errors.utils';
import { parseWebhookBody } from '../utils/pingen-webhook.utils';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Signed upload URLs are short-lived; the PDF is at most a few MB. */
const UPLOAD_TIMEOUT_MS = 60_000;
/** Bounded so that many tenants (or rotated credentials) cannot grow the token cache without limit. */
const MAX_CACHED_CLIENTS = 64;
/** Pingen webhook payload types (`data.type`) mapped onto the letter lifecycle. */
const WEBHOOK_STATUS_BY_TYPE: Record<string, PostalLetterStatus> = {
  webhook_issues: PostalLetterStatus.ACTION_REQUIRED,
  webhook_sent: PostalLetterStatus.SENT,
  webhook_dispatched: PostalLetterStatus.SENT,
  webhook_undeliverable: PostalLetterStatus.UNDELIVERABLE,
  webhook_delivered: PostalLetterStatus.DELIVERED,
};

/**
 * Pingen (https://www.pingen.de/de/post-api/) through the official `pingen2-sdk-js`: OAuth client credentials, signed
 * upload of the PDF, letter creation with `auto_send` (Pingen validates, prints and posts it), status via webhooks
 * (`issues`, `sent`, `undeliverable`, `delivered`) signed with HMAC-SHA256 in the `Signature` header.
 *
 * All settings belong to the tenant and are read per call.
 */
@Injectable()
export class PingenPostal implements PostalProvider {
  private readonly logger = new Logger(PingenPostal.name);
  private readonly clients = new Map<string, OAuth>();

  getType(): string {
    return PINGEN_PROVIDER_TYPE;
  }

  getDisplayName(): string {
    return PINGEN_NAME;
  }

  isConfigured(): boolean {
    return this.readSettings() !== null;
  }

  printsDuplex(): boolean {
    return PINGEN_SETTINGS.values.printMode === 'duplex';
  }

  /** Pingen reserves the zone above the address for its postage imprint and sender line (`protected_stamp_area`). */
  printsSenderBlock(): boolean {
    return true;
  }

  async sendLetter(params: SendPostalLetterParams): Promise<SendPostalLetterResult> {
    const settings = this.readSettings();

    if (!settings) {
      throw new PostalProviderError(
        'Pingen is not configured (PINGEN_CLIENT_ID, PINGEN_CLIENT_SECRET, PINGEN_ORGANISATION_ID)',
        false,
      );
    }

    const oauth = this.getOAuth(settings);

    try {
      const requestor = new ApiRequestor(await oauth.getAccessToken(), {
        useStaging: settings.useStaging,
        on401: async () => {
          oauth.invalidate();

          return await oauth.getAccessToken();
        },
      });
      const upload = await new FileUpload(requestor).requestFileUpload();

      await this.putFile(upload.url, params.pdf);

      // Posted through the requestor (not `Letters.create`) to send our own Idempotency-Key: Pingen replays the first
      // result for 24 h, so a retried delivery never creates a second letter.
      const response = await requestor.post(
        `/organisations/${settings.organisationId}/deliveries/letters`,
        buildJsonApi({
          type: 'letters',
          attributes: {
            file_original_name: params.fileName,
            file_url: upload.url,
            file_url_signature: upload.signature,
            address_position: params.addressPosition,
            auto_send: true,
            delivery_product: PINGEN_SETTINGS.values.deliveryProduct,
            print_mode: PINGEN_SETTINGS.values.printMode,
            print_spectrum: PINGEN_SETTINGS.values.printSpectrum,
          },
        }),
        { 'Idempotency-Key': params.idempotencyKey },
      );
      const letter = response.toResource<LetterAttributes>();

      if (!letter.id) {
        throw new Error('Pingen did not return a letter id');
      }

      return {
        externalId: letter.id,
        status: PostalLetterStatus.SUBMITTED,
        pageCount: typeof letter.attributes?.file_pages === 'number' ? letter.attributes.file_pages : null,
      };
    } catch (error) {
      throw new PostalProviderError(describePingenError(error), isRetryablePingenError(error));
    }
  }

  getWebhookSignatureHeader(): string {
    return 'signature';
  }

  extractWebhookLetterId(rawBody: string): string | null {
    const relationships = parseWebhookBody(rawBody)?.data?.relationships;
    const id = relationships?.['letter']?.data?.id ?? relationships?.['deliverable']?.data?.id;

    return typeof id === 'string' && UUID_PATTERN.test(id) ? id : null;
  }

  verifyWebhookSignature(rawBody: string, signature: string | undefined): boolean {
    const signingKey = PINGEN_SETTINGS.values.webhookSigningKey;

    if (!signingKey || !signature) {
      return false;
    }

    try {
      verifyWebhookSignature(rawBody, signature.trim().toLowerCase(), signingKey);

      return true;
    } catch {
      return false;
    }
  }

  parseWebhookEvent(rawBody: string): PostalLetterWebhookEvent | null {
    const data = parseWebhookBody(rawBody)?.data;
    const status = typeof data?.type === 'string' ? WEBHOOK_STATUS_BY_TYPE[data.type] : undefined;
    const externalLetterId = this.extractWebhookLetterId(rawBody);

    if (!status || !externalLetterId) {
      return null;
    }

    const reason = typeof data?.attributes?.reason === 'string' ? data.attributes.reason.trim() : '';

    return {
      externalLetterId,
      status,
      reason: reason ? reason.slice(0, POSTAL_LETTER_REASON_MAX_LENGTH) : null,
    };
  }

  private readSettings(): PingenAccount | null {
    const { clientId, clientSecret, organisationId, environment } = PINGEN_SETTINGS.values;

    // The organisation id is part of every API path: only well-formed UUIDs are used.
    if (!clientId || !clientSecret || !organisationId || !UUID_PATTERN.test(organisationId)) {
      return null;
    }

    return {
      clientId,
      clientSecret,
      organisationId,
      useStaging: environment === 'staging',
    };
  }

  /** One OAuth client (with its cached 12 h access token) per credential set and environment. */
  private getOAuth(settings: PingenAccount): OAuth {
    const key = createHash('sha256')
      .update(`${settings.useStaging ? 'staging' : 'production'}\n${settings.clientId}\n${settings.clientSecret}`)
      .digest('hex');
    const cached = this.clients.get(key);

    if (cached) {
      return cached;
    }

    if (this.clients.size >= MAX_CACHED_CLIENTS) {
      const oldest = this.clients.keys().next().value;

      if (oldest !== undefined) {
        this.clients.delete(oldest);
      }
    }

    const oauth = new OAuth({
      clientId: settings.clientId,
      clientSecret: settings.clientSecret,
      useStaging: settings.useStaging,
    });

    this.clients.set(key, oauth);

    return oauth;
  }

  /** PUT of the raw PDF to the signed upload URL (no authorization header, as Pingen requires). */
  private async putFile(url: string, pdf: Buffer): Promise<void> {
    if (!url.startsWith('https://')) {
      throw new Error('Pingen returned a non-HTTPS upload URL');
    }

    const response = await fetch(url, {
      method: 'PUT',
      body: new Uint8Array(pdf),
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`PDF upload to Pingen failed (status ${response.status})`);
    }
  }
}
