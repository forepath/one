import { type DocumentBlock, DocumentBlockType, DocumentFieldType, DocumentPartyKind } from '@decabill/documents-api';

import type { DocumentRenderInput } from '../../types/document-render.types';

import { DocumentHtmlService } from './document-html.service';

const input: DocumentRenderInput = {
  definition: { roles: [{ key: 'client', label: 'Client' }], blocks: [] },
  language: 'en',
  title: 'Contract',
  number: 'DOC-1',
  parties: [
    {
      roleKey: 'client',
      roleLabel: 'Client',
      name: 'Jane',
      email: 'jane@example.com',
      kind: DocumentPartyKind.EXTERNAL,
    },
  ],
} as never;
const field = { id: 'f1', type: DocumentFieldType.TEXT, role: 'client', required: false } as never;
const parties = (source: unknown): DocumentBlock =>
  ({ id: 'p', type: DocumentBlockType.CONTRACT_PARTIES, entries: [{ label: 'Party', source }] }) as never;

describe('DocumentHtmlService', () => {
  it('escapes what people write and prints the title once', () => {
    const html = new DocumentHtmlService();
    const text = { id: 't', type: DocumentBlockType.TEXT, markdown: 'Hi <script>alert(1)</script>' } as DocumentBlock;

    expect(html.render(input, [text], true)).toContain('DOC-1');
    expect(html.render(input, [text], false)).not.toContain('<script>');
  });

  it('labels fields with their role, in specimens inside of the box', () => {
    const html = new DocumentHtmlService();

    expect(html.fieldHtml(input, field)).toContain('doc-field__caption');
    expect(html.fieldHtml({ ...input, specimen: true }, field)).toContain('doc-field__label');
    expect(html.roleLabel(input, 'client')).toBe('Client');
    expect(html.roleLabel(input, 'unknown')).toBe('unknown');
  });

  it('prints the issuer, or a placeholder until there is one', () => {
    const issuer = { name: 'Issuer GmbH', addressLine1: 'Main 1', postalCode: '10115', city: 'Berlin', country: 'DE' };
    const block = parties({ type: 'issuer' });

    expect(new DocumentHtmlService({ getConfig: () => issuer } as never).render(input, [block], false)).toContain(
      'Issuer GmbH',
    );
    expect(new DocumentHtmlService().render(input, [block], false)).not.toContain('Issuer GmbH');
    expect(new DocumentHtmlService().render(input, [parties({ type: 'role', role: 'client' })], false)).toContain(
      'Jane',
    );
  });

  it('takes the colour of the tenant', () => {
    const branding = { getBranding: () => ({ accentColor: '#112233' }) };

    expect(new DocumentHtmlService(undefined, branding as never).accentColor()).toBe('#112233');
    expect(new DocumentHtmlService().accentColor()).toMatch(/^#/);
  });
});
