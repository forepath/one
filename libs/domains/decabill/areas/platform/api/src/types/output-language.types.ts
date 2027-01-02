/** Languages of documents and emails. */
export type DocumentLanguage = 'en' | 'de';

/** Anything that keeps the language it was written in, for example an invoice. */
export interface LanguageCarrier {
  language?: string | null;
}

/** Who knows the languages that people have chosen in their profiles. Answered by the application. */
export interface ProfileLanguagesApi {
  /** `null` without a profile or a choice. */
  findCustomerLanguage(userId: string): Promise<string | null>;
  findEmployeeLanguage(userId: string): Promise<string | null>;
}
