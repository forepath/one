import {
  extractVatIdCountryCode,
  isValidEuVatIdFormat,
  maskVatId,
  normalizeVatId,
  VAT_ID_JOBS,
  type VatIdJobsApi,
  type VatIdsApi,
  type VatIdValidationResult,
  VatIdValidationSource,
  VatIdValidationStatus,
} from '@decabill/tax-currency-api';
import { EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';

import { ViesClient } from '../clients/vies.client';
import { VAT_ID_EVENTS } from '../events/tax-currency.events';

type ViesCapability = 'available' | 'unavailable';

@Injectable()
export class VatIdValidationService implements VatIdsApi, OnModuleInit {
  private readonly logger = new Logger(VatIdValidationService.name);
  private capability: ViesCapability = 'unavailable';

  constructor(
    private readonly vies: ViesClient,
    @Inject(EVENTS) private readonly events: EventsApi,
    @Optional() @Inject(VAT_ID_JOBS) private readonly jobs?: VatIdJobsApi,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.probeCapability();
  }

  async probeCapability(): Promise<ViesCapability> {
    try {
      this.capability = (await this.vies.isReachable()) ? 'available' : 'unavailable';
    } catch (error) {
      this.capability = 'unavailable';
      this.logger.warn(`VIES capability probe failed; falling back to format/admin validation: ${String(error)}`);
    }

    return this.capability;
  }

  /**
   * Validate (or schedule validation of) a VAT ID after format normalization.
   */
  async validateOnProfileChange(params: {
    profileId: string;
    userId: string;
    vatId: string | null | undefined;
    country?: string | null;
  }): Promise<VatIdValidationResult> {
    const normalized = normalizeVatId(params.vatId);

    if (!normalized) {
      return {
        status: VatIdValidationStatus.NONE,
        source: null,
        validatedAt: null,
        vatId: null,
      };
    }

    if (!isValidEuVatIdFormat(normalized)) {
      this.publishStatus(params.userId, params.profileId, VatIdValidationStatus.INVALID, normalized);

      return {
        status: VatIdValidationStatus.INVALID,
        source: VatIdValidationSource.FORMAT_ONLY,
        validatedAt: new Date(),
        vatId: normalized,
      };
    }

    if (this.capability === 'unavailable') {
      await this.probeCapability();
    }

    if (this.capability === 'unavailable') {
      this.events.publish(
        VAT_ID_EVENTS.unavailable,
        {
          profileId: params.profileId,
          userId: params.userId,
          vatIdMasked: maskVatId(normalized),
          status: VatIdValidationStatus.UNAVAILABLE,
        },
        params.userId,
      );

      return {
        status: VatIdValidationStatus.UNAVAILABLE,
        source: VatIdValidationSource.FORMAT_ONLY,
        validatedAt: null,
        vatId: normalized,
      };
    }

    try {
      const valid = await this.isValid(normalized);
      const status = valid ? VatIdValidationStatus.VALID : VatIdValidationStatus.INVALID;

      this.publishStatus(params.userId, params.profileId, status, normalized);

      return {
        status,
        source: VatIdValidationSource.VIES_SYNC,
        validatedAt: new Date(),
        vatId: normalized,
      };
    } catch (error) {
      this.logger.warn(
        `VIES sync validation failed for profile ${params.profileId} (${maskVatId(normalized)}): ${String(error)}`,
      );

      if (this.capability === 'available' && this.jobs) {
        this.events.publish(
          VAT_ID_EVENTS.pending,
          {
            profileId: params.profileId,
            userId: params.userId,
            vatIdMasked: maskVatId(normalized),
            status: VatIdValidationStatus.PENDING,
          },
          params.userId,
        );

        await this.jobs.enqueueUnit({
          profileId: params.profileId,
          userId: params.userId,
          vatId: normalized,
        });

        return {
          status: VatIdValidationStatus.PENDING,
          source: VatIdValidationSource.VIES_ASYNC,
          validatedAt: null,
          vatId: normalized,
        };
      }

      this.events.publish(
        VAT_ID_EVENTS.unavailable,
        {
          profileId: params.profileId,
          userId: params.userId,
          vatIdMasked: maskVatId(normalized),
          status: VatIdValidationStatus.UNAVAILABLE,
        },
        params.userId,
      );

      return {
        status: VatIdValidationStatus.UNAVAILABLE,
        source: VatIdValidationSource.FORMAT_ONLY,
        validatedAt: null,
        vatId: normalized,
      };
    }
  }

  async validateAsync(params: { profileId: string; userId: string; vatId: string }): Promise<VatIdValidationResult> {
    const normalized = normalizeVatId(params.vatId);

    if (!normalized || !isValidEuVatIdFormat(normalized)) {
      return {
        status: VatIdValidationStatus.INVALID,
        source: VatIdValidationSource.FORMAT_ONLY,
        validatedAt: new Date(),
        vatId: normalized,
      };
    }

    try {
      const valid = await this.isValid(normalized);
      const status = valid ? VatIdValidationStatus.VALID : VatIdValidationStatus.INVALID;

      this.publishStatus(params.userId, params.profileId, status, normalized);

      return {
        status,
        source: VatIdValidationSource.VIES_ASYNC,
        validatedAt: new Date(),
        vatId: normalized,
      };
    } catch (error) {
      this.logger.warn(`VIES async validation failed for profile ${params.profileId}: ${String(error)}`);

      return {
        status: VatIdValidationStatus.UNAVAILABLE,
        source: VatIdValidationSource.FORMAT_ONLY,
        validatedAt: null,
        vatId: normalized,
      };
    }
  }

  markValidatedByAdmin(vatId: string | null | undefined): VatIdValidationResult {
    const normalized = normalizeVatId(vatId);

    return {
      status: VatIdValidationStatus.VALID,
      source: VatIdValidationSource.ADMIN,
      validatedAt: new Date(),
      vatId: normalized,
    };
  }

  private async isValid(vatId: string): Promise<boolean> {
    const country = extractVatIdCountryCode(vatId);

    return country !== null && (await this.vies.isValid(country, vatId.slice(2)));
  }

  private publishStatus(userId: string, profileId: string, status: VatIdValidationStatus, vatId: string): void {
    const event =
      status === VatIdValidationStatus.VALID
        ? VAT_ID_EVENTS.succeeded
        : status === VatIdValidationStatus.INVALID
          ? VAT_ID_EVENTS.failed
          : null;

    if (!event) {
      return;
    }

    this.events.publish(
      event,
      {
        profileId,
        userId,
        vatIdMasked: maskVatId(vatId),
        status,
      },
      userId,
    );
  }
}
