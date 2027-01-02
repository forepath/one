import {
  buildPostalRecipient,
  CUSTOMER_CHANNELS,
  type CustomerChannelsApi,
  CustomerDeliveryPreference,
  normalizeCustomerReference,
} from '@decabill/profiles-api';
import { normalizeVatId, VatIdValidationStatus } from '@decabill/tax-currency-api';
import { normalizeOutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import type { CustomerProfileDto } from '../dto/customer-profile.dto';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerNumberSequencesRepository } from '../repositories/customer-number-sequences.repository';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { parseNotificationRoutingInput } from '../utils/notification-routing-input.utils';
import { inferCustomerType } from '../utils/profile-fields.utils';

import { CustomerCurrencyService } from './customer-currency.service';
import { ProfileEventsService } from './profile-events.service';
import { ProfileVatIdsService } from './profile-vat-ids.service';
import { RoutingChangeNoticesService } from './routing-change-notices.service';

/** Stores customers. The same rules for the customer and for staff. */
@Injectable()
export class CustomerProfilesService {
  constructor(
    private readonly profiles: CustomerProfilesRepository,
    private readonly numbers: CustomerNumberSequencesRepository,
    private readonly vatIds: ProfileVatIdsService,
    private readonly currencies: CustomerCurrencyService,
    private readonly events: ProfileEventsService,
    private readonly routingNotices: RoutingChangeNoticesService,
    @Inject(CUSTOMER_CHANNELS) private readonly channels: CustomerChannelsApi,
  ) {}

  async findByUserId(userId: string): Promise<CustomerProfileEntity | null> {
    return await this.profiles.findByUserId(userId);
  }

  async upsert(userId: string, dto: CustomerProfileDto): Promise<CustomerProfileEntity> {
    const existing = await this.profiles.findByUserId(userId);
    const patch = this.toPatch(dto, existing);

    this.assertDeliveryPreference(patch, existing);

    const saved = existing ? await this.profiles.update(existing.id, patch) : await this.create(userId, patch);

    // Before the check of the VAT id, which asks another service and can fail.
    if ('notificationRouting' in patch) {
      await this.routingNotices.announceProfile(
        userId,
        existing?.notificationRouting,
        saved.notificationRouting,
        existing?.email,
      );
    }

    const vatId = await this.vatIds.checkAfterChange(saved, userId, existing, patch);
    const profile = vatId ? await this.profiles.update(saved.id, vatId) : saved;

    this.events.publishCustomer(existing ? 'updated' : 'created', profile);

    return profile;
  }

  async revalidateVatId(userId: string): Promise<CustomerProfileEntity> {
    const profile = await this.profiles.findByUserId(userId);

    if (!profile) throw new BadRequestException('Customer profile not found');

    return await this.profiles.update(profile.id, await this.vatIds.check(profile, userId));
  }

  async confirmVatId(profileId: string): Promise<CustomerProfileEntity> {
    const profile = await this.profiles.getById(profileId);
    const updated = await this.profiles.update(profile.id, this.vatIds.confirm(profile.vatId));

    this.events.publishCustomer('updated', updated, ['vat_id_validated']);

    return updated;
  }

  private async create(userId: string, patch: Partial<CustomerProfileEntity>): Promise<CustomerProfileEntity> {
    const { number, numberScope } = await this.numbers.nextCustomerNumber();

    return await this.profiles.create({
      userId,
      ...patch,
      customerNumber: number,
      numberScope,
      vatIdValidationStatus: patch.vatIdValidationStatus ?? VatIdValidationStatus.NONE,
      // Stored, so that a later default of the tenant does not move the customer.
      billingCurrency: this.currencies.tenantDefaultCurrency(),
    });
  }

  /**
   * Letters can only be chosen while the operator can send them. Who already has them can save other fields after that,
   * but the postal address has to be complete every time.
   */
  private assertDeliveryPreference(
    patch: Partial<CustomerProfileEntity>,
    existing: CustomerProfileEntity | null,
  ): void {
    const { LETTER } = CustomerDeliveryPreference;

    if ((patch.preferredDeliveryChannel ?? existing?.preferredDeliveryChannel) !== LETTER) return;

    if (existing?.preferredDeliveryChannel !== LETTER && !this.channels.isPostalDeliveryAvailable()) {
      throw new BadRequestException('Delivery by letter is not available');
    }

    if (!buildPostalRecipient({ ...existing, ...patch })) {
      throw new BadRequestException(
        'Delivery by letter needs a complete postal address (name, street, postal code, city and country)',
      );
    }
  }

  /** The currency is never part of it: `CustomerCurrencyService` changes it while nothing is open. */
  private toPatch(dto: CustomerProfileDto, existing: CustomerProfileEntity | null): Partial<CustomerProfileEntity> {
    const { notificationRouting, ...fields } = dto;
    const patch: Partial<CustomerProfileEntity> = { ...fields };
    const customerType = inferCustomerType({ ...existing, ...dto });

    delete patch.billingCurrency;

    if (customerType) patch.customerType = customerType;

    if ('vatId' in dto) patch.vatId = normalizeVatId(dto.vatId);

    if ('standingOrderReference' in dto) {
      patch.standingOrderReference = normalizeCustomerReference(dto.standingOrderReference);
    }

    if ('language' in dto) patch.language = normalizeOutputLanguage(dto.language);

    if ('buyerReference' in dto) patch.buyerReference = normalizeCustomerReference(dto.buyerReference);

    // Replaces all routes. Groups without a recipient are left out.
    if ('notificationRouting' in dto) patch.notificationRouting = parseNotificationRoutingInput(notificationRouting);

    return patch;
  }
}
