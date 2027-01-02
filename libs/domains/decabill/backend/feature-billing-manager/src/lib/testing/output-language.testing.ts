import type { LanguageCarrier, OutputLanguageApi } from '@decabill/platform-api';
import { normalizeOutputLanguage, resolveOutputLanguage } from '@forepath/shared/backend/util-i18n';

interface TestProfiles {
  findByUserId(userId: string): Promise<LanguageCarrier | null>;
}

const NO_PROFILES: TestProfiles = { findByUserId: () => Promise.resolve(null) };

/** Languages for specs, with the default of the environment. */
export function createTestOutputLanguage(customers = NO_PROFILES, employees = NO_PROFILES): OutputLanguageApi {
  const defaultLanguage = () => resolveOutputLanguage(process.env['BILLING_DEFAULT_LANGUAGE']);
  const forProfile = (profile: LanguageCarrier | null | undefined) =>
    resolveOutputLanguage(profile?.language, defaultLanguage());

  return {
    defaultLanguage,
    forProfile,
    forCustomer: async (userId) => forProfile(userId ? await customers.findByUserId(userId) : null),
    forEmployee: async (userId) => forProfile(userId ? await employees.findByUserId(userId) : null),
    ofRecord: (record) => normalizeOutputLanguage(record?.language) ?? 'en',
    localizedSetting: () => '',
  };
}
