import { buildSkrTemplate } from './skr-template.utils';

describe('German charts of accounts', () => {
  const [skr03, skr04] = (['SKR03', 'SKR04'] as const).map(buildSkrTemplate);
  const numberOf = ({ accounts }: typeof skr03, name: string): string | undefined =>
    accounts.find((account) => account.name === name)?.number;

  it('have the same accounts under their own numbers', () => {
    expect([skr03.key, skr04.key]).toEqual(['DE-SKR03', 'DE-SKR04']);
    expect(numberOf(skr03, 'Forderungen aus Lieferungen und Leistungen')).toBe('1400');
    expect(numberOf(skr04, 'Forderungen aus Lieferungen und Leistungen')).toBe('1200');
  });

  it('use every number once', () => {
    for (const { accounts } of [skr03, skr04]) {
      expect(new Set(accounts.map(({ number }) => number)).size).toBe(accounts.length);
    }
  });
});
