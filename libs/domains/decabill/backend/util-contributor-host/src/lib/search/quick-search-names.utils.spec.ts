import { companyOrPerson, personName } from './quick-search-names.utils';

describe('names in search results', () => {
  it('prefer the company and ignore empty names', () => {
    expect(personName('p')).toBe("NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.last_name)), '')");
    expect(companyOrPerson('p')).toBe(`COALESCE(NULLIF(TRIM(p.company), ''), ${personName('p')})`);
  });
});
