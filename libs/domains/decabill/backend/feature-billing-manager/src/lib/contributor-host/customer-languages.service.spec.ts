import { CustomerLanguagesService } from './customer-languages.service';

describe('CustomerLanguagesService', () => {
  const profiles = { findByUserId: jest.fn() };
  const service = new CustomerLanguagesService(profiles as never);

  afterEach(() => {
    delete process.env['BILLING_DEFAULT_LANGUAGE'];
  });

  it.each([
    [{ language: 'de' }, undefined, 'de'],
    [{ language: 'de-AT' }, 'en', 'de'],
    [{ language: 'en' }, 'de', 'en'],
    [{ language: null }, 'de', 'de'],
    [null, ' DE ', 'de'],
    [null, undefined, 'en'],
  ])('profile %j and default %s: %s', async (profile, fallback, expected) => {
    profiles.findByUserId.mockResolvedValue(profile);

    if (fallback) process.env['BILLING_DEFAULT_LANGUAGE'] = fallback;

    await expect(service.getLanguage('u1')).resolves.toBe(expected);
  });
});
