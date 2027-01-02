import { buildOpsRequest, parseOpsResponse } from './opensrs-xml.utils';

describe('opensrs-xml.utils', () => {
  it('keeps nesting and special characters', () => {
    const value = { a: ['1', { b: `<&>"'ü` }], c: '' };

    expect(parseOpsResponse(buildOpsRequest('x', 'y', value))?.['attributes']).toEqual(value);
    expect(parseOpsResponse('<html/>')).toBeNull();
  });

  it('reads entities, comments and empty items, and never expands entities of the document', () => {
    const block = (items: string): string =>
      `<OPS_envelope><body><data_block><dt_assoc>${items}</dt_assoc></data_block></body></OPS_envelope>`;

    expect(
      parseOpsResponse(
        block(`<!-- x --><item key='a'>&#65;&#x42;&unknown;</item><item key="b"/><item key="c">1</item>`),
      ),
    ).toEqual({ a: 'AB&unknown;', b: '', c: '1' });
    expect(parseOpsResponse('<data_block>text</data_block>')).toBeNull();
  });

  it('sorts lists by their index', () => {
    expect(
      parseOpsResponse(
        '<data_block><dt_assoc><item key="l"><dt_array><item key="1">b</item><item key="0">a</item></dt_array></item></dt_assoc></data_block>',
      ),
    ).toEqual({ l: ['a', 'b'] });
  });
});
