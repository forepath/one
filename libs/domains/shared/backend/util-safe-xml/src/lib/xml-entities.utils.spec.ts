import { decodeXmlEntities } from './xml-entities.utils';

describe('decodeXmlEntities', () => {
  it.each([
    ['plain', 'plain'],
    ['a &amp; b &lt;c&gt; &quot;&apos;', 'a & b <c> "\''],
    ['&#228;&#x1F600;', 'ä😀'],
  ])('decodes %s', (raw, expected) => expect(decodeXmlEntities(raw)).toBe(expected));

  it.each(['&nbsp;', '&amp', '&#xZZ;', '&#0;', '&#xD800;'])('refuses %s', (raw) => {
    expect(() => decodeXmlEntities(raw)).toThrow('line 1');
  });
});
