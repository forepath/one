import type { CustomerLanguagesApi, EmailLanguage } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

/** Tells contributors in which language they write to a customer. */
@Injectable()
export class CustomerLanguagesService implements CustomerLanguagesApi {
  constructor(private readonly profiles: CustomerProfilesRepository) {}

  async getLanguage(userId: string): Promise<EmailLanguage> {
    const language = (await this.profiles.findByUserId(userId))?.language ?? process.env['BILLING_DEFAULT_LANGUAGE'];

    return language?.trim().toLowerCase().startsWith('de') ? 'de' : 'en';
  }
}
