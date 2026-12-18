import { normalizeEmailCc } from './normalize-email-cc';

describe('normalizeEmailCc', () => {
  it('returns an empty list without cc', () => {
    expect(normalizeEmailCc('a@example.com')).toEqual([]);
    expect(normalizeEmailCc('a@example.com', null)).toEqual([]);
  });

  it('drops blanks, the primary recipient and duplicates case-insensitively', () => {
    expect(
      normalizeEmailCc('A@example.com', [' b@example.com ', '', 'a@EXAMPLE.com', 'B@example.com', 'c@example.com']),
    ).toEqual(['b@example.com', 'c@example.com']);
  });
});
