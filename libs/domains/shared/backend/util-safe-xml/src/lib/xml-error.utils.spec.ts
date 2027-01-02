import { createXmlError, truncateName } from './xml-error.utils';

describe('errors of the parser', () => {
  it('know the line', () => {
    expect(createXmlError('Broken', 'a\nb\nc', 4)).toMatchObject({
      message: 'Broken (line 3)',
      reason: 'Broken',
      locator: 'line 3',
    });
  });

  it('do not repeat long names from the file', () => {
    expect(truncateName('short')).toBe('short');
    expect(truncateName('x'.repeat(50))).toBe(`${'x'.repeat(40)}…`);
  });
});
