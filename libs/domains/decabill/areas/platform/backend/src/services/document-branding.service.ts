import { DEFAULT_DOCUMENT_BRAND_COLOR, type DocumentBranding, type DocumentBrandingApi } from '@decabill/platform-api';
import {
  createSettingsScopedCache,
  normalizeSettingValue,
  type SettingsOf,
} from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { DOCUMENT_BRAND_COLOR_KEY, DOCUMENT_LOGO_KEY } from '../constants/document-branding.constants';
import { PLATFORM_SETTINGS } from '../constants/platform.settings';

/**
 * Logo and color of the current tenant. Values from the environment are not checked when they are set, and they end up
 * in the HTML of documents. So every value is checked again here.
 */
@Injectable()
export class DocumentBrandingService implements DocumentBrandingApi, OnModuleInit {
  private readonly logger = new Logger(DocumentBrandingService.name);
  private readonly branding = createSettingsScopedCache<DocumentBranding>(() => this.readBranding());

  constructor(@Inject(PLATFORM_SETTINGS.token) private readonly settings: SettingsOf<typeof PLATFORM_SETTINGS>) {}

  onModuleInit(): void {
    this.branding.clear();
  }

  getBranding(): DocumentBranding {
    return this.branding.get();
  }

  private readBranding(): DocumentBranding {
    const logoDataUri = this.check(DOCUMENT_LOGO_KEY, this.settings.documentLogo);
    const accentColor =
      this.check(DOCUMENT_BRAND_COLOR_KEY, this.settings.documentBrandColor) || DEFAULT_DOCUMENT_BRAND_COLOR;

    return logoDataUri ? { logoDataUri, accentColor } : { accentColor };
  }

  /** Empty for invalid values. */
  private check(key: string, value: string | undefined): string {
    const definition = PLATFORM_SETTINGS.definitions.find((setting) => setting.key === key);

    if (!value || !definition) return '';

    try {
      return normalizeSettingValue(definition, value);
    } catch (error) {
      this.logger.warn(`Ignoring ${key}: ${(error as Error).message}`);

      return '';
    }
  }
}
