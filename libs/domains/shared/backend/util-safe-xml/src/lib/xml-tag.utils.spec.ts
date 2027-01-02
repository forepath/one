import { buildElement, extendNamespaceScope, readStartTag } from './xml-tag.utils';

describe('start tags', () => {
  it('reads the name, attributes and namespaces', () => {
    const input = `<n:a xmlns:n="urn:x" n:id='1' />`;
    const tag = readStartTag(input, 0);

    expect(tag).toMatchObject({ qname: 'n:a', selfClosing: true, end: input.length });

    const element = buildElement(tag, extendNamespaceScope(new Map(), tag.prefixes), input, 0);

    expect(element).toMatchObject({ name: 'a', namespace: 'urn:x', children: [], text: '' });
    expect(element.attributes['id']).toBe('1');
  });

  it('does not change the namespaces of the parent', () => {
    const parent = new Map([['', 'urn:a']]);

    expect(extendNamespaceScope(parent, undefined)).toBe(parent);
    expect(extendNamespaceScope(parent, new Map([['', 'urn:b']])).get('')).toBe('urn:b');
    expect(parent.get('')).toBe('urn:a');
  });

  it.each(['<a', '<a b>', '<a b=1>', '<a b="1"c="2">', '<1a>', '<a:>', '<a b="<">', '<a / >'])(
    'refuses %s',
    (input) => {
      expect(() => readStartTag(input, 0)).toThrow('line 1');
    },
  );

  it('refuses an attribute that is there twice', () => {
    const input = '<a x:b="1" y:b="2">';

    expect(() => buildElement(readStartTag(input, 0), new Map(), input, 0)).toThrow('Duplicate attribute "b"');
  });
});
