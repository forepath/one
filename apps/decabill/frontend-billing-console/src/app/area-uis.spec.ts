import { AREA_UIS } from './area-uis';
import { CONTRIBUTOR_UIS } from './contributor-uis';

describe('AREA_UIS', () => {
  it('have keys that no other part of the console uses', () => {
    const keys = [...AREA_UIS, ...CONTRIBUTOR_UIS].map(({ key }) => key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it('name themselves', () => {
    expect(AREA_UIS.map(({ key, displayName }) => [key, displayName?.()])).toEqual([
      ['documents', expect.stringMatching(/\S/)],
      ['files', expect.stringMatching(/\S/)],
      ['notifications', expect.stringMatching(/\S/)],
      ['output', expect.stringMatching(/\S/)],
      ['platform', expect.stringMatching(/\S/)],
      ['profiles', expect.stringMatching(/\S/)],
      ['search', expect.stringMatching(/\S/)],
      ['signing', expect.stringMatching(/\S/)],
      ['tax-currency', expect.stringMatching(/\S/)],
    ]);
  });
});
