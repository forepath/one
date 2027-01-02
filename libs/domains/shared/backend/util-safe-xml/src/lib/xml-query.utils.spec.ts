import { parseXml } from './xml-parser.utils';
import { attributeOf, child, children, textAt } from './xml-query.utils';

describe('reading elements', () => {
  const root = parseXml('<a><b id="1"><c> text </c></b><b id="2"><c> </c></b></a>');

  it('follows a path to the first match', () => {
    expect(attributeOf(child(root, 'b'), 'id')).toBe('1');
    expect(child(root)).toBe(root);
    expect(child(root, 'x', 'y')).toBeUndefined();
  });

  it('lists the children with a name', () => {
    expect(children(root, 'b').map((element) => attributeOf(element, 'id'))).toEqual(['1', '2']);
    expect(children(undefined, 'b')).toEqual([]);
  });

  it('reads text without the space around it, and nothing for empty elements', () => {
    expect(textAt(root, 'b', 'c')).toBe('text');
    expect(textAt(children(root, 'b')[1], 'c')).toBeUndefined();
  });

  it('knows only the attributes of the file', () => {
    expect(attributeOf(root, 'toString')).toBeUndefined();
    expect(attributeOf(undefined, 'id')).toBeUndefined();
  });
});
