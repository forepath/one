export type EmailSubjectTranslate = (key: string, params?: Readonly<Record<string, unknown>>) => string;

export type EmailSubjectBuilder =
  | string
  | ((context: Record<string, unknown>, translate?: EmailSubjectTranslate) => string);

export type EmailSubjectRegistry = Record<string, EmailSubjectBuilder>;

export function resolveEmailSubject(
  registry: EmailSubjectRegistry,
  templateKey: string,
  context: Record<string, unknown> = {},
  translate?: EmailSubjectTranslate,
): string {
  const builder = registry[templateKey];

  if (builder == null) {
    throw new Error(`No email subject registered for template key "${templateKey}"`);
  }

  return typeof builder === 'function' ? builder(context, translate) : builder;
}
