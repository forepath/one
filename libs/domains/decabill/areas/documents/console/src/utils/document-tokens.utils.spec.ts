import {
  fieldToken,
  findTokenRanges,
  mapBuildingBlockFields,
  normalizeEditorMarkdown,
  parseFieldTokens,
  parseVariables,
} from './document-tokens.utils';

describe('document tokens', () => {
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

  it('maps building block fields to document roles with prefixed ids', () => {
    expect(mapBuildingBlockFields('[[signature:a:s1]] [[text:b:t?]]', { a: 'client' }, 'b9')).toBe(
      '[[signature:client:b9_s1]] [[text:b:t?]]',
    );
  });
});
