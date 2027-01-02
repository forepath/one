import { type CustomerEmailLanguagesApi, PROFILE_DEFAULTS, type ProfileDefaultsApi } from '@decabill/profiles-api';
import { Inject, Injectable } from '@nestjs/common';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';

/** Tells contributors in which language they write to a customer. */
@Injectable()
export class CustomerLanguagesService implements CustomerEmailLanguagesApi {
  constructor(
    private readonly profiles: CustomerProfilesRepository,
    @Inject(PROFILE_DEFAULTS) private readonly defaults: ProfileDefaultsApi,
  ) {}

  async getLanguage(userId: string): Promise<'de' | 'en'> {
    const language = (await this.profiles.findByUserId(userId))?.language ?? this.defaults.findLanguage();

    return language?.trim().toLowerCase().startsWith('de') ? 'de' : 'en';
  }
}
