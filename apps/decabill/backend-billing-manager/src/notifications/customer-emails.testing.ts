import { CustomerEmailsService } from '@decabill/notifications';
import type { CustomerEmailsApi } from '@decabill/notifications-api';
import {
  BillingOutputLanguageService,
  OutputLanguagesService,
  RecipientDirectoryService,
} from '@forepath/decabill/backend';
import type { EmailDelivery } from '@forepath/notification-delivery-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

/** Sends emails to the given dispatcher, with the rules for recipients and languages. */
export function createEmails(
  dispatcher: EmailDelivery,
  profiles: object,
  users: object,
  references: object = { createQueryBuilder: () => ({}) },
  languages: object = new BillingOutputLanguageService({} as never, {} as never),
): CustomerEmailsApi<OutputLanguage> {
  const directory = new RecipientDirectoryService(
    ...([profiles, users, references] as ConstructorParameters<typeof RecipientDirectoryService>),
  );

  return new CustomerEmailsService(
    dispatcher,
    directory,
    new OutputLanguagesService(languages as BillingOutputLanguageService),
  );
}
