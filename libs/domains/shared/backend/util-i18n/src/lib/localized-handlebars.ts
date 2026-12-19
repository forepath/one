import * as Handlebars from 'handlebars';

import type { MessageCatalog } from './message-catalog';
import { outputFormatter } from './output-formatter';
import { resolveOutputLanguage, type OutputLanguage } from './output-languages';

/** Context key holding the output language of a render (`{{t}}` and the formatters read it from the root context). */
export const OUTPUT_LANGUAGE_CONTEXT_KEY = 'lang';

function languageOf(options: Handlebars.HelperOptions): OutputLanguage {
  const root = (options.data as { root?: Record<string, unknown> } | undefined)?.root;

  return resolveOutputLanguage(root?.[OUTPUT_LANGUAGE_CONTEXT_KEY]);
}

/** Last helper argument is Handlebars' options object; the rest are positional values. */
function splitArgs(args: unknown[]): { values: unknown[]; options: Handlebars.HelperOptions } {
  return { values: args.slice(0, -1), options: args[args.length - 1] as Handlebars.HelperOptions };
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/**
 * Isolated Handlebars environment (own helpers and partials, so products never overwrite each other's partials) with
 * localization helpers. The render context must carry the output language as `lang`:
 *
 * - `{{t "invoice.pdf.issueDate"}}`, `{{t "email.greeting" name=customerName}}`, plural via `count=`
 * - `{{formatDate value}}`, `{{formatDateTime value timeZone}}`, `{{formatTime value timeZone}}`
 * - `{{formatNumber value digits}}`, `{{formatAmount value currency}}`, `{{formatPercent value}}`
 * - `{{countryName code}}`
 *
 * Helper results are escaped like any other value.
 */
export function createLocalizedHandlebars(catalog: MessageCatalog): typeof Handlebars {
  const env = Handlebars.create();

  env.registerHelper('t', function (this: unknown, ...args: unknown[]) {
    const { values, options } = splitArgs(args);
    const key = String(values[0] ?? '');

    return catalog.translate(languageOf(options), key, (options.hash ?? {}) as Record<string, unknown>);
  });
  env.registerHelper('formatDate', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);

    return outputFormatter(languageOf(options)).date(values[0] as Date | string, optionalString(values[1]));
  });
  env.registerHelper('formatDateTime', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);

    return outputFormatter(languageOf(options)).dateTime(values[0] as Date | string, optionalString(values[1]));
  });
  env.registerHelper('formatTime', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);

    return outputFormatter(languageOf(options)).time(values[0] as Date | string, optionalString(values[1]));
  });
  env.registerHelper('formatNumber', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);
    const digits = typeof values[1] === 'number' ? values[1] : undefined;

    return outputFormatter(languageOf(options)).number(values[0] as number, digits);
  });
  env.registerHelper('formatAmount', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);

    return outputFormatter(languageOf(options)).amount(values[0] as number, optionalString(values[1]));
  });
  env.registerHelper('formatPercent', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);

    return outputFormatter(languageOf(options)).percent(values[0] as number);
  });
  env.registerHelper('countryName', (...args: unknown[]) => {
    const { values, options } = splitArgs(args);

    return outputFormatter(languageOf(options)).country(values[0] as string);
  });

  return env;
}
