import {
  createLocalizedHandlebars,
  MessageCatalog,
  OUTPUT_LANGUAGE_CONTEXT_KEY,
  resolveOutputLanguage,
  type OutputLanguage,
} from '@forepath/shared/backend/util-i18n';
import { Injectable } from '@nestjs/common';
import type * as Handlebars from 'handlebars';

import { loadEmailLayoutPartial, loadEmailTemplate } from './email-template.loader';

export interface RenderedEmailBodies {
  html: string;
  text: string;
}

/** Handlebars sources by template key, for templates that are no files of the application. */
export type EmailTemplateSources = Readonly<Record<string, RenderedEmailBodies>>;

export interface EmailRenderOptions {
  templates?: EmailTemplateSources;
  /** Catalog for the `{{t}}` helper (localized templates). */
  messages?: MessageCatalog;
  /** Output language; exposed to templates as `lang` (default `en`). */
  language?: OutputLanguage;
}

/** Catalog key of the plain-text footer's VAT ID label (optional in a catalog). */
export const EMAIL_FOOTER_VAT_LABEL_KEY = 'email.layout.vatIdLabel';

const EMPTY_CATALOG = new MessageCatalog({ en: {}, de: {} });

interface RenderEnvironment {
  handlebars: typeof Handlebars;
  compiled: Map<string, Handlebars.TemplateDelegate>;
  layouts: Set<string>;
}

/**
 * Renders email bodies from Handlebars files. Every message catalog gets its own isolated Handlebars environment, so
 * layout partials of different template roots and products never overwrite each other.
 */
@Injectable()
export class EmailTemplateRendererService {
  private readonly environments = new Map<MessageCatalog, RenderEnvironment>();

  render(
    roots: string[],
    templateKey: string,
    context: Record<string, unknown>,
    options: EmailRenderOptions = {},
  ): RenderedEmailBodies {
    const messages = options.messages ?? EMPTY_CATALOG;
    const language = resolveOutputLanguage(options.language);
    const environment = this.environmentFor(messages);
    const rootsKey = roots.join('|');

    this.ensureLayoutRegistered(environment, roots, rootsKey);

    const renderContext = { ...context, [OUTPUT_LANGUAGE_CONTEXT_KEY]: language };
    const html = this.compile(environment, roots, rootsKey, templateKey, 'html', options.templates)(renderContext);
    let text = this.compile(environment, roots, rootsKey, templateKey, 'text', options.templates)(renderContext);
    const companyName = typeof context.companyName === 'string' ? context.companyName.trim() : '';
    const companyFrom = parseCompanyFrom(context.companyFrom);

    if (companyName.length > 0) {
      text = `${companyName}\n\n${text}`;
    }

    if (companyFrom) {
      const vatLabel = messages.has(EMAIL_FOOTER_VAT_LABEL_KEY)
        ? messages.translate(language, EMAIL_FOOTER_VAT_LABEL_KEY)
        : 'VAT:';
      const footerLines = [
        companyFrom.name,
        ...companyFrom.lines,
        ...(companyFrom.vatId ? [`${vatLabel} ${companyFrom.vatId}`] : []),
        ...(companyFrom.email ? [companyFrom.email] : []),
      ];

      text = `${text}\n\n${footerLines.join('\n')}`;
    }

    return { html, text };
  }

  private environmentFor(messages: MessageCatalog): RenderEnvironment {
    let environment = this.environments.get(messages);

    if (!environment) {
      environment = { handlebars: createLocalizedHandlebars(messages), compiled: new Map(), layouts: new Set() };
      this.environments.set(messages, environment);
    }

    return environment;
  }

  private compile(
    environment: RenderEnvironment,
    roots: string[],
    rootsKey: string,
    templateKey: string,
    variant: 'html' | 'text',
    sources: EmailTemplateSources = {},
  ): Handlebars.TemplateDelegate {
    const key = `${rootsKey}::${templateKey}::${variant}`;
    let template = environment.compiled.get(key);

    if (!template) {
      template = environment.handlebars.compile(
        sources[templateKey]?.[variant] ?? loadEmailTemplate(roots, templateKey, variant),
      );
      environment.compiled.set(key, template);
    }

    return template;
  }

  /**
   * Registers the layout partial of these roots. Environments are per catalog and each product passes its own catalog
   * and roots, so the partial name `email-layout` is effectively namespaced per product.
   */
  private ensureLayoutRegistered(environment: RenderEnvironment, roots: string[], rootsKey: string): void {
    if (environment.layouts.has(rootsKey)) {
      return;
    }

    environment.handlebars.registerPartial('email-layout', loadEmailLayoutPartial(roots));
    environment.layouts.add(rootsKey);
  }
}

function parseCompanyFrom(value: unknown): { name: string; lines: string[]; vatId?: string; email?: string } | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const record = value as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name.trim() : '';

  if (!name) {
    return null;
  }

  const lines = Array.isArray(record.lines)
    ? record.lines.filter((line): line is string => typeof line === 'string' && line.trim().length > 0)
    : [];
  const vatId = typeof record.vatId === 'string' && record.vatId.trim() ? record.vatId.trim() : undefined;
  const email = typeof record.email === 'string' && record.email.trim() ? record.email.trim() : undefined;

  return { name, lines, ...(vatId ? { vatId } : {}), ...(email ? { email } : {}) };
}
