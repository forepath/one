import { escapeRegExp, neutralizeSpreadsheetFormula } from './text-safety';

describe('escapeRegExp', () => {
  it('escapes every regex metacharacter so input matches literally', () => {
    const input = 'a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o/p-q';
    const pattern = new RegExp(`^${escapeRegExp(input)}$`);

    expect(pattern.test(input)).toBe(true);
    expect(pattern.test('aXb*c+d?e^f$g{h}i(j)k|l[m]n\\o/p-q')).toBe(false);
  });

  it('neutralizes catastrophic patterns', () => {
    expect(() => new RegExp(escapeRegExp('(a+)+$'))).not.toThrow();
    expect(new RegExp(escapeRegExp('(a+)+$')).test('(a+)+$')).toBe(true);
  });
});

describe('neutralizeSpreadsheetFormula', () => {
  it('prefixes formula-like cells with an apostrophe', () => {
    for (const value of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tx', '\rx']) {
      expect(neutralizeSpreadsheetFormula(value)).toBe(`'${value}`);
    }
  });

  it('leaves ordinary text untouched', () => {
    for (const value of ['Invoice 12', 'a=b', '', ' =1']) {
      expect(neutralizeSpreadsheetFormula(value)).toBe(value);
    }
  });
});
