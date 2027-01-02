import { PROVIDER_NOTICE_EVENTS } from '@agenstra/notifications-api';

import { providerEventTexts } from './provider-event-texts.labels';

describe('providerEventTexts', () => {
  it('describe every event of providers', () => {
    const texts = providerEventTexts();

    expect(Object.keys(texts)).toEqual([...PROVIDER_NOTICE_EVENTS]);
    expect(Object.values(texts).every(({ label, description }) => label && description)).toBe(true);
  });
});
