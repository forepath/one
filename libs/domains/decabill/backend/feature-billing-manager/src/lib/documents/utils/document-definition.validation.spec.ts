import { DocumentBlockType, DocumentFieldType } from '../constants/document.constants';

import type { DocumentDefinition, TemplateDefinition } from './document-definition.types';
import {
  collectDocumentFields,
  signatureBlockFieldId,
  templateForLanguage,
  validateBuildingBlockContent,
  validateDocumentDefinition,
  validateTemplateDefinition,
} from './document-definition.validation';
import {
  escapeMarkdownText,
  mapBuildingBlockFields,
  parseFieldTokens,
  parseVariables,
  substituteVariables,
} from './document-tokens.util';

const UUID = '0b6f8c2e-1c1d-4e5f-9a6b-7c8d9e0f1a2b';

function definition(overrides: Partial<DocumentDefinition> = {}): DocumentDefinition {
  return {
    roles: [
      { key: 'client', label: 'Client' },
      { key: 'contractor', label: 'Contractor' },
    ],
    blocks: [
      {
        id: 'b1',
        type: DocumentBlockType.CONTRACT_PARTIES,
        entries: [
          { id: 'p1', label: 'Client', source: { type: 'role', role: 'client' } },
          { id: 'p2', label: 'Contractor', source: { type: 'issuer' } },
        ],
      },
      {
        id: 'b2',
        type: DocumentBlockType.TEXT,
        markdown: 'Agreement with {{customer.company}}. Ref [[text:client:ref?]]',
      },
      { id: 'b3', type: DocumentBlockType.SIGNATURE, roles: ['client', 'contractor'] },
      {
        id: 'b4',
        type: DocumentBlockType.PDF,
        storedFileId: UUID,
        pageCount: 2,
        fields: [
          {
            id: 'init1',
            type: DocumentFieldType.INITIALS,
            role: 'client',
            required: true,
            page: 2,
            x: 0.1,
            y: 0.8,
            w: 0.1,
            h: 0.05,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('document tokens', () => {
  it('parses fields and variables', () => {
    expect(parseFieldTokens('A [[signature:client:s1]] B [[date:client:d1?]] [[bogus:client:x]]')).toEqual([
      { type: 'signature', role: 'client', id: 's1', required: true },
      { type: 'date', role: 'client', id: 'd1', required: false },
    ]);
    expect(parseVariables('{{customer.company}} and {{ offer.number }} and {{customer.company}}')).toEqual([
      'customer.company',
      'offer.number',
    ]);
  });

  it('maps building block roles and prefixes field ids', () => {
    expect(
      mapBuildingBlockFields('[[signature:a:s]] [[text:b:t?]] [[name:x:n]]', { a: 'client', b: 'contractor' }, 'blk'),
    ).toBe('[[signature:client:blk_s]] [[text:contractor:blk_t?]] [[name:x:n]]');
  });

  it('inserts variable values as literal text', () => {
    expect(substituteVariables('Dear {{customer.name}} {{offer.number}}', { 'customer.name': '*Evil* [x](y)' })).toBe(
      'Dear \\*Evil\\* \\[x\\]\\(y\\) {{offer.number}}',
    );
    expect(escapeMarkdownText('a\nb')).toBe('a  \nb');
  });
});

describe('validateDocumentDefinition', () => {
  it('accepts a valid definition and collects every field', () => {
    expect(validateDocumentDefinition(definition())).toEqual([]);
    expect(collectDocumentFields(definition()).map((field) => field.id)).toEqual([
      'ref',
      signatureBlockFieldId('b3', 'client'),
      signatureBlockFieldId('b3', 'contractor'),
      'init1',
    ]);
  });

  it('reports unknown roles, variables, field types, duplicate fields and out-of-page areas', () => {
    const errors = validateDocumentDefinition(
      definition({
        blocks: [
          {
            id: 'b1',
            type: DocumentBlockType.TEXT,
            markdown: '[[signature:nobody:s]] {{customer.password}} [[magic:client:m]]',
          },
          { id: 'b2', type: DocumentBlockType.TEXT, markdown: '[[text:client:same]] [[text:client:same]]' },
          {
            id: 'b3',
            type: DocumentBlockType.PDF,
            storedFileId: UUID,
            pageCount: 1,
            fields: [
              {
                id: 'f',
                type: DocumentFieldType.SIGNATURE,
                role: 'client',
                required: true,
                page: 2,
                x: 0.9,
                y: 0.1,
                w: 0.2,
                h: 0.1,
              },
            ],
          },
        ],
      }),
    );

    expect(errors.join('\n')).toContain('unknown role "nobody"');
    expect(errors.join('\n')).toContain('unknown variable {{customer.password}}');
    expect(errors.join('\n')).toContain('unknown field type in [[magic:client:m]]');
    expect(errors.join('\n')).toContain('page out of range');
    expect(errors.join('\n')).toContain('area must lie within the page');
  });

  it('reports duplicate field ids once the blocks are valid', () => {
    expect(
      validateDocumentDefinition(
        definition({
          blocks: [{ id: 'b', type: DocumentBlockType.TEXT, markdown: '[[text:client:x]] [[text:client:x]]' }],
        }),
      ),
    ).toEqual(['field "x": duplicate id']);
  });

  it('checks contract party sources', () => {
    const errors = validateDocumentDefinition(
      definition({
        blocks: [
          {
            id: 'cp',
            type: DocumentBlockType.CONTRACT_PARTIES,
            entries: [
              { id: 'x', label: 'Client', source: { type: 'role', role: 'ghost' } },
              { id: 'y', label: '', source: { type: 'custom', name: '' } },
            ],
          },
        ],
      }),
    );

    expect(errors).toEqual(
      expect.arrayContaining([
        'block "cp", party "Client": unknown role "ghost"',
        'block "cp": party label is required',
        'block "cp", party "": name is required',
      ]),
    );
  });
});

describe('templates and building blocks', () => {
  const template: TemplateDefinition = {
    languages: ['en', 'de'],
    title: { en: 'Service agreement', de: 'Dienstleistungsvertrag' },
    roles: [{ key: 'client', label: { en: 'Client', de: 'Auftraggeber' } }],
    blocks: [
      {
        id: 't',
        type: DocumentBlockType.TEXT,
        markdown: { en: 'Sign [[signature:client:s]]', de: 'Unterschrift [[signature:client:s]]' },
      },
    ],
  };

  it('accepts complete translations with identical fields', () => {
    expect(validateTemplateDefinition(template)).toEqual([]);
    expect(templateForLanguage(template, 'de').blocks[0]).toEqual({
      id: 't',
      type: 'text',
      markdown: 'Unterschrift [[signature:client:s]]',
    });
  });

  it('rejects missing translations and differing fields', () => {
    const errors = validateTemplateDefinition({
      ...template,
      title: { en: 'Only English' },
      blocks: [
        {
          id: 't',
          type: DocumentBlockType.TEXT,
          markdown: { en: '[[signature:client:s]]', de: '[[signature:client:other]]' },
        },
      ],
    });

    expect(errors).toEqual(
      expect.arrayContaining(['title (de) is required', 'block "t": fields differ between languages']),
    );
  });

  it('validates building block content', () => {
    expect(
      validateBuildingBlockContent({
        languages: ['en', 'de'],
        title: { en: 'Liability', de: 'Haftung' },
        markdown: { en: 'Initials [[initials:a:i]]', de: 'Kürzel [[initials:a:i]]' },
        roles: [{ key: 'a', label: { en: 'Party A', de: 'Partei A' } }],
      }),
    ).toEqual([]);
    expect(
      validateBuildingBlockContent({
        languages: ['en', 'de'],
        title: { en: 'X', de: 'X' },
        markdown: { en: '[[initials:a:i]]', de: 'no fields' },
        roles: [{ key: 'a', label: { en: 'A', de: 'A' } }],
      }),
    ).toEqual(['fields differ between languages']);
  });
});
