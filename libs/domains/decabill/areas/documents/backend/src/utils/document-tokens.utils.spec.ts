import {
  escapeMarkdownText,
  fieldSignature,
  findInvalidFieldTokens,
  isDocumentVariable,
  isVariablePath,
  mapBuildingBlockFields,
  parseFieldTokens,
  parseVariables,
  substituteVariables,
} from './document-tokens.utils';

describe('tokens of documents', () => {
  it('reads fields, and reports unknown types', () => {
    const text = '[[text:client:place]] [[date:client:d1?]] [[foo:client:x]] [[text:Client:bad]]';

    expect(parseFieldTokens(text)).toEqual([
      { type: 'text', role: 'client', id: 'place', required: true },
      { type: 'date', role: 'client', id: 'd1', required: false },
    ]);
    expect(findInvalidFieldTokens(text)).toEqual(['[[foo:client:x]]']);
    expect(fieldSignature(parseFieldTokens(text))).toBe('date:client:d1:0|text:client:place:1');
  });

  it('reads variables once', () => {
    expect(parseVariables('{{customer.name}} {{ customer.name }} {{x}} {{customer.}} {{offer.total}}')).toEqual([
      'customer.name',
      'offer.total',
    ]);
    expect([isVariablePath('a.b'), isVariablePath('a'), isVariablePath('A.b'), isVariablePath('a.1')]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect([isDocumentVariable('customer.name'), isDocumentVariable('customer.secret')]).toEqual([true, false]);
  });

  it('writes values as plain text and leaves missing ones', () => {
    expect(substituteVariables('{{customer.name}} {{offer.total}}', { 'customer.name': '*A* [x](y)\nB' })).toBe(
      '\\*A\\* \\[x\\]\\(y\\)  \nB {{offer.total}}',
    );
    expect(escapeMarkdownText('1. a_b')).toBe('1\\. a\\_b');
  });

  it('gives the fields of a building block the roles of the document', () => {
    expect(mapBuildingBlockFields('[[text:a:x?]] [[text:b:y]]', { a: 'client' }, 'block')).toBe(
      '[[text:client:block_x?]] [[text:b:y]]',
    );
  });
});
