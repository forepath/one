import { profilesEventTexts } from './profiles-event-texts.labels';

describe('profilesEventTexts', () => {
  const texts = profilesEventTexts();

  it('has a name and a description for every event', () => {
    for (const { label, description } of Object.values(texts)) {
      expect(label).toBeTruthy();
      expect(description).toBeTruthy();
    }
  });

  it('only describes events of this area', () => {
    const prefixes = new Set(Object.keys(texts).map((event) => event.split('.')[0]));

    expect([...prefixes].sort()).toEqual([
      'customer_profile',
      'customer_reference',
      'customer_trust',
      'employee_profile',
    ]);
  });
});
