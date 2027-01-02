import {
  FALLBACK_OUTPUT_LANGUAGE,
  OUTPUT_LANGUAGE_LOCALES,
  OUTPUT_LANGUAGES,
  type OutputLanguage,
} from './output-languages';

/** A message: plain text, or plural forms selected by the `count` parameter (`Intl.PluralRules` categories). */
export type CatalogMessage =
  | string
  | { one?: string; other: string; zero?: string; two?: string; few?: string; many?: string };

/** Flat messages of one language, keyed by dotted ids (`invoice.pdf.issueDate`). */
export type MessageCatalogEntries = Readonly<Record<string, CatalogMessage>>;

/** Messages of every output language of one catalog owner (billing, identity, ...). */
export type LanguageMessageCatalogs = Readonly<Record<OutputLanguage, MessageCatalogEntries>>;

export type MessageParams = Readonly<Record<string, unknown>>;

export type Translate = (key: string, params?: MessageParams) => string;

const PARAM_PATTERN = /\{(\w+)\}/g;

/**
 * Looks up messages per language with `{param}` interpolation. Unknown keys throw: catalogs are code, so a missing key
 * is a bug that must fail tests, never print a raw id into a customer document.
 */
export class MessageCatalog {
  private readonly pluralRules = new Map<OutputLanguage, Intl.PluralRules>();

  constructor(private readonly catalogs: LanguageMessageCatalogs) {}

  /** Combines catalogs of several owners; later owners must not redefine keys of earlier ones. */
  static merge(...owners: LanguageMessageCatalogs[]): MessageCatalog {
    const merged = {} as Record<OutputLanguage, Record<string, CatalogMessage>>;

    for (const language of OUTPUT_LANGUAGES) {
      merged[language] = {};

      for (const owner of owners) {
        for (const [key, message] of Object.entries(owner[language] ?? {})) {
          if (key in merged[language]) {
            throw new Error(`Duplicate message key "${key}" (${language})`);
          }

          merged[language][key] = message;
        }
      }
    }

    return new MessageCatalog(merged);
  }

  /** This catalog and more messages. Keys that exist already are refused. */
  with(...owners: LanguageMessageCatalogs[]): MessageCatalog {
    return MessageCatalog.merge(this.catalogs, ...owners);
  }

  has(key: string): boolean {
    return key in (this.catalogs[FALLBACK_OUTPUT_LANGUAGE] ?? {});
  }

  translate(language: OutputLanguage, key: string, params: MessageParams = {}): string {
    const message = this.catalogs[language]?.[key];

    if (message === undefined) {
      throw new Error(`Unknown message key "${key}" (${language})`);
    }

    const text = typeof message === 'string' ? message : this.selectPlural(language, message, params['count']);

    return text.replace(PARAM_PATTERN, (match, name: string) => {
      const value = params[name];

      return value === undefined || value === null ? '' : String(value);
    });
  }

  /** Translator bound to one language. */
  forLanguage(language: OutputLanguage): Translate {
    return (key, params) => this.translate(language, key, params);
  }

  private selectPlural(language: OutputLanguage, message: Exclude<CatalogMessage, string>, count: unknown): string {
    const numeric = typeof count === 'number' ? count : Number(count);

    if (!Number.isFinite(numeric)) {
      return message.other;
    }

    let rules = this.pluralRules.get(language);

    if (!rules) {
      rules = new Intl.PluralRules(OUTPUT_LANGUAGE_LOCALES[language]);
      this.pluralRules.set(language, rules);
    }

    const category = rules.select(numeric) as keyof typeof message;

    return message[category] ?? message.other;
  }
}

/** Keys that are missing in some language or only exist there (empty = catalogs are complete). */
export function findMessageCatalogMismatches(catalogs: LanguageMessageCatalogs): string[] {
  const allKeys = new Set<string>();

  for (const language of OUTPUT_LANGUAGES) {
    Object.keys(catalogs[language] ?? {}).forEach((key) => allKeys.add(key));
  }

  const problems: string[] = [];

  for (const key of [...allKeys].sort()) {
    for (const language of OUTPUT_LANGUAGES) {
      const message = catalogs[language]?.[key];

      if (message === undefined) {
        problems.push(`${language}: missing "${key}"`);
        continue;
      }

      const reference = catalogs[FALLBACK_OUTPUT_LANGUAGE]?.[key];

      if (reference !== undefined && paramNames(reference).join() !== paramNames(message).join()) {
        problems.push(`${language}: parameters of "${key}" differ from ${FALLBACK_OUTPUT_LANGUAGE}`);
      }
    }
  }

  return problems;
}

function paramNames(message: CatalogMessage): string[] {
  const texts = typeof message === 'string' ? [message] : Object.values(message).filter((v): v is string => !!v);
  const names = new Set<string>();

  for (const text of texts) {
    for (const match of text.matchAll(PARAM_PATTERN)) {
      if (match[1] !== 'count') {
        names.add(match[1]);
      }
    }
  }

  return [...names].sort();
}
