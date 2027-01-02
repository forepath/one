import { CustomerEmailsService } from '@decabill/notifications';
import type { CustomerEmailsApi } from '@decabill/notifications-api';
import type { LanguageCarrier, OutputLanguageApi } from '@decabill/platform-api';
import { OutputLanguagesService, RecipientDirectoryService } from '@forepath/decabill/backend';
import type { EmailDelivery } from '@forepath/notification-delivery-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

const languageOf = (carrier: LanguageCarrier | null | undefined): OutputLanguage =>
  carrier?.language === 'de' ? 'de' : 'en';

/** English unless something else was chosen, like the platform without settings. */
export const LANGUAGES = {
  defaultLanguage: () => 'en',
  forProfile: languageOf,
  ofRecord: languageOf,
} as OutputLanguageApi;

/** Sends emails to the given dispatcher, with the rules for recipients and languages. */
export function createEmails(
  dispatcher: EmailDelivery,
  profiles: object,
  users: object,
  references: object = { createQueryBuilder: () => ({}) },
  languages: object = LANGUAGES,
): CustomerEmailsApi<OutputLanguage> {
  const directory = new RecipientDirectoryService(
    ...([profiles, users, references] as ConstructorParameters<typeof RecipientDirectoryService>),
  );

  return new CustomerEmailsService(dispatcher, directory, new OutputLanguagesService(languages as OutputLanguageApi));
}
