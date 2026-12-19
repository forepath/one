import type { TemplateDefinition } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  addBuildingBlockLanguage,
  addTemplateLanguage,
  documentRoleColor,
  documentRoleKey,
  documentToEditorDefinition,
  editorToDocumentDefinition,
  emptyBuildingBlockContent,
  fieldToken,
  findTokenRanges,
  mapBuildingBlockFields,
  newEditorId,
  newTemplateBlock,
  normalizeEditorMarkdown,
  parseFieldTokens,
  parseVariables,
  removeTemplateLanguage,
  rolesUsedByBlock,
} from './document-editor.model';

describe('document editor model', () => {
  it('builds and parses field tokens (optional fields end with ?)', () => {
    const markdown = `Sign ${fieldToken({ type: 'signature', role: 'client', id: 'f_1', required: true })} and ${fieldToken({ type: 'text', role: 'client', id: 'f-2', required: false })}`;

    expect(markdown).toBe('Sign [[signature:client:f_1]] and [[text:client:f-2?]]');
    expect(parseFieldTokens(markdown)).toEqual([
      { type: 'signature', role: 'client', id: 'f_1', required: true },
      { type: 'text', role: 'client', id: 'f-2', required: false },
    ]);
    expect(parseFieldTokens('[[unknown:client:x]]')).toEqual([]);
    expect(parseVariables('{{customer.company}} {{ offer.number }} {{customer.company}}')).toEqual([
      'customer.company',
      'offer.number',
    ]);
  });

  it('finds token ranges for chips in order', () => {
    const text = 'A {{customer.name}} B [[date:client:d1?]]';

    expect(findTokenRanges(text)).toEqual([
      { from: 2, to: 19, kind: 'variable', name: 'customer.name' },
      { from: 22, to: 41, kind: 'field', type: 'date', role: 'client', required: false },
    ]);
  });

  it('undoes the serializer escaping inside tokens only', () => {
    expect(normalizeEditorMarkdown('Sign \\[\\[signature:client:f\\_1]] here')).toBe(
      'Sign [[signature:client:f_1]] here',
    );
    expect(normalizeEditorMarkdown('\\[\\[text:my\\_role:x?\\]\\] \\{\\{customer.company\\}\\}')).toBe(
      '[[text:my_role:x?]] {{customer.company}}',
    );
    expect(normalizeEditorMarkdown('Literal \\[\\[not a token]] and a\\_b')).toBe(
      'Literal \\[\\[not a token]] and a\\_b',
    );
  });

  it('creates ids that match the field id pattern', () => {
    expect(newEditorId('f')).toMatch(/^f_[A-Za-z0-9]{1,10}$/);
  });

  it('derives unique role keys from labels', () => {
    expect(documentRoleKey('Service provider', [])).toBe('service_provider');
    expect(documentRoleKey('Client', ['client'])).toBe('client_2');
    expect(documentRoleKey('123', [])).toBe('role');
  });

  it('colours roles by position', () => {
    const roles = [{ key: 'a' }, { key: 'b' }];

    expect(documentRoleColor('b', roles)).not.toBe(documentRoleColor('a', roles));
    expect(documentRoleColor('x', roles)).toBe('#6b7280');
  });

  const template: TemplateDefinition = {
    languages: ['en'],
    title: { en: 'Agreement' },
    roles: [{ key: 'client', label: { en: 'Client' } }],
    blocks: [
      { id: 't1', type: 'text', markdown: { en: 'Hello [[signature:client:f1]]' } },
      {
        id: 'p1',
        type: 'contract_parties',
        title: { en: 'Parties' },
        entries: [{ id: 'e1', label: { en: 'Client' }, source: { type: 'role', role: 'client' } }],
      },
      { id: 'd1', type: 'pdf', files: { en: { storedFileId: 's1', pageCount: 2 } }, fields: [] },
    ],
  };

  it('adds a language as a copy of another and removes it again', () => {
    const both = addTemplateLanguage(template, 'de', 'en');

    expect(both.languages).toEqual(['en', 'de']);
    expect(both.title).toEqual({ en: 'Agreement', de: 'Agreement' });
    expect(both.roles[0].label).toEqual({ en: 'Client', de: 'Client' });
    expect((both.blocks[0] as { markdown: object }).markdown).toEqual({
      en: 'Hello [[signature:client:f1]]',
      de: 'Hello [[signature:client:f1]]',
    });
    // Uploaded PDFs need their own file per language.
    expect((both.blocks[2] as { files: object }).files).toEqual({ en: { storedFileId: 's1', pageCount: 2 } });

    const back = removeTemplateLanguage(both, 'en');

    expect(back.languages).toEqual(['de']);
    expect(back.title).toEqual({ de: 'Agreement' });
    expect((back.blocks[2] as { files: object }).files).toEqual({});
    expect(removeTemplateLanguage(back, 'de')).toBe(back);
  });

  it('adds a building block language as a copy', () => {
    const content = { ...emptyBuildingBlockContent('en'), markdown: { en: 'Text' }, title: { en: 'NDA' } };

    expect(addBuildingBlockLanguage(content, 'de')).toEqual(
      expect.objectContaining({ languages: ['en', 'de'], markdown: { en: 'Text', de: 'Text' } }),
    );
  });

  it('converts single-language documents to the editor shape and back', () => {
    const document = editorToDocumentDefinition(template, 'en');

    expect(document.title).toBe('Agreement');
    expect(document.definition.roles).toEqual([{ key: 'client', label: 'Client' }]);
    expect(document.definition.blocks[0]).toEqual({
      id: 't1',
      type: 'text',
      markdown: 'Hello [[signature:client:f1]]',
    });
    expect(document.definition.blocks[2]).toEqual({
      id: 'd1',
      type: 'pdf',
      storedFileId: 's1',
      pageCount: 2,
      fields: [],
    });
    expect(documentToEditorDefinition(document.definition, 'en', document.title)).toEqual(template);
  });

  it('creates blocks with values for every language', () => {
    expect(newTemplateBlock('text', ['en', 'de'])).toEqual(
      expect.objectContaining({ type: 'text', markdown: { en: '', de: '' } }),
    );
    expect(newTemplateBlock('signature', ['en'])).toEqual(expect.objectContaining({ type: 'signature', roles: [] }));
  });

  it('maps building block fields to document roles with prefixed ids', () => {
    expect(mapBuildingBlockFields('[[signature:a:s1]] [[text:b:t?]]', { a: 'client' }, 'b9')).toBe(
      '[[signature:client:b9_s1]] [[text:b:t?]]',
    );
  });

  it('lists the roles a block uses', () => {
    expect(rolesUsedByBlock(template.blocks[0])).toEqual(['client']);
    expect(rolesUsedByBlock(template.blocks[1])).toEqual(['client']);
    expect(rolesUsedByBlock({ id: 's', type: 'signature', roles: ['a', 'b'] })).toEqual(['a', 'b']);
  });
});
