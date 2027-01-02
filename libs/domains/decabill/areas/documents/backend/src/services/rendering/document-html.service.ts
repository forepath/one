import {
  type ContractPartyEntry,
  type DocumentBlock,
  DocumentBlockType,
  type InlineFieldToken,
} from '@decabill/documents-api';
import {
  DOCUMENT_BRANDING,
  ISSUER_PROFILES,
  type DocumentBrandingApi,
  type IssuerProfilesApi,
} from '@decabill/platform-api';
import { type OutputLanguage, resolveCountryDisplayName } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { DEFAULT_ACCENT_COLOR, DOCUMENT_HANDLEBARS, DOCUMENT_TEXTS } from '../../constants/document-texts.constants';
import type { BlockView, DocumentRenderInput, PartyEntryView, RenderParty } from '../../types/document-render.types';
import { signatureBlockFieldId } from '../../utils/document-definition.utils';
import { escapeHtml, fieldAnchorHref, renderDocumentMarkdown } from '../../utils/document-markdown.utils';
import { readDocumentContentTemplate } from '../../utils/document-templates.utils';
import { escapeMarkdownLiteral } from '../../utils/rendering/render-segments.utils';

/** Writes documents as HTML: texts, fields, signatures and parties. Specimens show names instead of values. */
@Injectable()
export class DocumentHtmlService {
  private compiledTemplate?: ReturnType<typeof DOCUMENT_HANDLEBARS.compile>;

  constructor(
    @Optional() @Inject(ISSUER_PROFILES) private readonly issuerConfig?: IssuerProfilesApi,
    @Optional() @Inject(DOCUMENT_BRANDING) private readonly brandingConfig?: DocumentBrandingApi,
  ) {}

  /** HTML of one part of the document. The title is only on the first one. */
  render(input: DocumentRenderInput, blocks: DocumentBlock[], showHeader: boolean, extra: BlockView[] = []): string {
    this.compiledTemplate ??= DOCUMENT_HANDLEBARS.compile(readDocumentContentTemplate());

    const branding = this.brandingConfig?.getBranding() ?? { accentColor: DEFAULT_ACCENT_COLOR };
    const subtitle = input.number ? this.t(input.language, 'documentRender.number', { number: input.number }) : '';

    return this.compiledTemplate({
      lang: input.language,
      title: input.title,
      subtitle,
      showHeader,
      specimen: input.specimen === true,
      specimenNotice: input.specimen ? input.specimenNotice : undefined,
      branding,
      blocks: [...blocks.map((block) => this.blockView(input, block)), ...extra],
    });
  }

  roleLabel(input: DocumentRenderInput, role: string): string {
    return (
      input.definition.roles?.find((entry) => entry.key === role)?.label?.trim() ||
      this.partyFor(input, role)?.roleLabel ||
      role
    );
  }

  /** Inline field box (an anchor to the field host; specimens show type and role). */
  fieldHtml(input: DocumentRenderInput, token: InlineFieldToken): string {
    const label = input.specimen
      ? `<span class="doc-field__label">${escapeHtml(
          `${this.t(input.language, 'documentRender.fieldFor', {
            field: this.t(input.language, `documentRender.field.${token.type}`),
            role: this.roleLabel(input, token.role),
          })}${token.required ? '' : ` (${this.t(input.language, 'documentRender.optional')})`}`,
        )}</span>`
      : '';
    const content = token.type === 'checkbox' ? '' : label;
    const box = `<a class="doc-field doc-field--${escapeHtml(token.type)}" href="${escapeHtml(fieldAnchorHref(token.id))}">${content}</a>`;

    if (input.specimen || token.type === 'checkbox') {
      return box;
    }

    // Signable documents: a caption below the box (outside the measured area, so stamped values never cover it) tells
    // paper signers which box is theirs.
    const caption = this.t(input.language, 'documentRender.fieldFor', {
      field: this.t(input.language, `documentRender.field.${token.type}`),
      role: this.roleLabel(input, token.role),
    });

    return `<span class="doc-field-wrap">${box}<span class="doc-field__caption">${escapeHtml(caption)}</span></span>`;
  }

  /** Main colour of the tenant. */
  accentColor(): string {
    return this.brandingConfig?.getBranding()?.accentColor ?? DEFAULT_ACCENT_COLOR;
  }

  private blockView(input: DocumentRenderInput, block: DocumentBlock): BlockView {
    switch (block.type) {
      case DocumentBlockType.TEXT:
        return { html: this.markdownHtml(input, block.markdown ?? '') };
      case DocumentBlockType.BUILDING_BLOCK:
        return {
          html: this.markdownHtml(
            input,
            block.markdown ?? escapeMarkdownLiteral(this.t(input.language, 'documentRender.buildingBlockMissing')),
          ),
        };
      case DocumentBlockType.PAGE_BREAK:
        return { pageBreak: true };
      case DocumentBlockType.SIGNATURE:
        return {
          signatures: (block.roles ?? []).map((role) => {
            const party = this.partyFor(input, role);
            const roleLabel = this.roleLabel(input, role);

            return {
              href: fieldAnchorHref(signatureBlockFieldId(block.id, role)),
              roleLabel,
              ...(party?.name ? { name: party.name } : {}),
              ...(party?.company ? { company: party.company } : {}),
              ...(input.specimen
                ? {
                    boxLabel: this.t(input.language, 'documentRender.fieldFor', {
                      field: this.t(input.language, 'documentRender.field.signature'),
                      role: roleLabel,
                    }),
                  }
                : {}),
            };
          }),
        };
      case DocumentBlockType.CONTRACT_PARTIES:
        return {
          parties: {
            title: block.title?.trim() || this.t(input.language, 'documentRender.contractParties'),
            entries: (block.entries ?? []).map((entry) => this.partyEntryView(input, entry)),
          },
        };
      default:
        return {};
    }
  }

  private markdownHtml(input: DocumentRenderInput, markdown: string): string {
    return renderDocumentMarkdown(markdown, {
      renderField: (token) => this.fieldHtml(input, token),
      ...(input.specimen
        ? { renderVariable: (name: string) => `<span class="doc-variable">[${escapeHtml(name)}]</span>` }
        : {}),
    });
  }

  private partyFor(input: DocumentRenderInput, role: string): RenderParty | undefined {
    return input.parties.find((party) => party.roleKey === role);
  }

  private partyEntryView(input: DocumentRenderInput, entry: ContractPartyEntry): PartyEntryView {
    const label = entry.label?.trim() || this.t(input.language, 'documentRender.party.unknownRole');
    const source = entry.source;

    if (source?.type === 'custom') {
      return {
        label,
        name: source.name,
        ...(source.company ? { company: source.company } : {}),
        lines: (source.addressLines ?? []).filter((line) => line.trim().length > 0),
        ...(source.note ? { note: source.note } : {}),
        ...(source.email
          ? { email: this.t(input.language, 'documentRender.party.email', { email: source.email }) }
          : {}),
      };
    }

    if (source?.type === 'issuer') {
      const issuer = this.issuerConfig?.getConfig();

      if (!issuer?.name?.trim()) {
        return { label, placeholder: this.t(input.language, 'documentRender.party.placeholder', { role: label }) };
      }

      const country = resolveCountryDisplayName(issuer.country, input.language);

      return {
        label,
        name: issuer.name,
        lines: [
          issuer.addressLine1,
          issuer.addressLine2 ?? '',
          `${issuer.postalCode ?? ''} ${issuer.city ?? ''}`.trim(),
          country ?? '',
        ].filter((line) => (line ?? '').trim().length > 0),
        ...(issuer.vatId
          ? { vatId: this.t(input.language, 'documentRender.party.vatId', { vatId: issuer.vatId }) }
          : {}),
        ...(issuer.email?.trim()
          ? { email: this.t(input.language, 'documentRender.party.email', { email: issuer.email.trim() }) }
          : {}),
      };
    }

    const role = source?.type === 'role' ? source.role : '';
    const party = this.partyFor(input, role);

    if (!party || input.specimen) {
      return {
        label,
        placeholder: this.t(input.language, 'documentRender.party.placeholder', { role: this.roleLabel(input, role) }),
      };
    }

    return {
      label,
      name: party.name,
      ...(party.company ? { company: party.company } : {}),
      lines: (party.addressLines ?? []).filter((line) => line.trim().length > 0),
      ...(party.email ? { email: this.t(input.language, 'documentRender.party.email', { email: party.email }) } : {}),
    };
  }

  private t(language: OutputLanguage, key: string, params?: Record<string, unknown>): string {
    return DOCUMENT_TEXTS.translate(language, key, params);
  }
}
