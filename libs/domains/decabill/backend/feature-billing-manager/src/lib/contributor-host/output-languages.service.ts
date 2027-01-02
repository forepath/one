import type { OutputLanguages } from '@decabill/notifications-api';
import { type LanguageCarrier, OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import { BILLING_MESSAGES } from '../i18n/billing-messages';

/** Joins the language of the platform with the texts, which still lie together for all areas. */
@Injectable()
export class OutputLanguagesService implements OutputLanguages<OutputLanguage> {
  constructor(@Inject(OUTPUT_LANGUAGE) private readonly languages: OutputLanguageApi) {}

  defaultLanguage(): OutputLanguage {
    return this.languages.defaultLanguage();
  }

  forProfile(profile: LanguageCarrier | null | undefined): OutputLanguage {
    return this.languages.forProfile(profile);
  }

  ofRecord(record: LanguageCarrier | null | undefined): OutputLanguage {
    return this.languages.ofRecord(record);
  }

  translate(language: OutputLanguage, key: string, params?: Record<string, string | number>): string {
    return BILLING_MESSAGES.translate(language, key, params);
  }
}
