import type { OutputLanguages } from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Injectable } from '@nestjs/common';

import { BILLING_MESSAGES } from '../i18n/billing-messages';
import { BillingOutputLanguageService, type LanguageCarrier } from '../services/billing-output-language.service';

/** Languages and texts of everything that leaves the application, until the platform is an area of its own. */
@Injectable()
export class OutputLanguagesService implements OutputLanguages<OutputLanguage> {
  constructor(private readonly languages: BillingOutputLanguageService) {}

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
