import type { EmailSubjectBuilder } from '@forepath/shared/backend/util-email';

export function asString(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

/**
 * Subject from the billing catalog in the email's language (`email.<template>.subject`, parameters from the template
 * context); `english` is used when the notifications module has no message catalog.
 */
export function subject(
  key: string,
  english: (context: Record<string, unknown>) => string,
  params: (context: Record<string, unknown>) => Record<string, string> = () => ({}),
): EmailSubjectBuilder {
  return (context, translate) => (translate ? translate(key, params(context)) : english(context));
}
