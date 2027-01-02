import {
  type DocumentLanguage,
  type LanguageCarrier,
  localizedSettingKey,
  type OutputLanguageApi,
  PROFILE_LANGUAGES,
  type ProfileLanguagesApi,
} from '@decabill/platform-api';
import {
  FALLBACK_OUTPUT_LANGUAGE,
  normalizeOutputLanguage,
  resolveOutputLanguage,
} from '@forepath/shared/backend/util-i18n';
import { resolveSettingValue, type SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { PLATFORM_SETTINGS } from '../constants/platform.settings';

/** Decides in which language documents and emails are written. */
@Injectable()
export class OutputLanguageService implements OutputLanguageApi {
  constructor(
    @Inject(PROFILE_LANGUAGES) private readonly profiles: ProfileLanguagesApi,
    @Inject(PLATFORM_SETTINGS.token) private readonly settings: SettingsOf<typeof PLATFORM_SETTINGS>,
  ) {}

  defaultLanguage(): DocumentLanguage {
    return this.settings.defaultLanguage;
  }

  forProfile(profile: LanguageCarrier | null | undefined): DocumentLanguage {
    return resolveOutputLanguage(profile?.language, this.defaultLanguage());
  }

  async forCustomer(userId: string | null | undefined): Promise<DocumentLanguage> {
    return this.forProfile(userId ? { language: await this.profiles.findCustomerLanguage(userId) } : null);
  }

  async forEmployee(userId: string | null | undefined): Promise<DocumentLanguage> {
    return this.forProfile(userId ? { language: await this.profiles.findEmployeeLanguage(userId) } : null);
  }

  ofRecord(record: LanguageCarrier | null | undefined): DocumentLanguage {
    return normalizeOutputLanguage(record?.language) ?? FALLBACK_OUTPUT_LANGUAGE;
  }

  localizedSetting(key: string, language: DocumentLanguage): string {
    return resolveSettingValue(localizedSettingKey(key, language))?.trim() || (resolveSettingValue(key)?.trim() ?? '');
  }
}
