import { BillingOutputLanguageService } from '../services/billing-output-language.service';

import { OutputLanguagesService } from './output-languages.service';

describe('OutputLanguagesService', () => {
  const service = new OutputLanguagesService(new BillingOutputLanguageService({} as never, {} as never));

  it('takes the language of the customer or of the record', () => {
    expect(service.forProfile({ language: 'de' })).toBe('de');
    expect(service.ofRecord({ language: 'de' })).toBe('de');
    expect(service.forProfile(null)).toBe(service.defaultLanguage());
  });

  it('translates texts', () => {
    expect(service.translate('de', 'common.customerFallbackName')).toBe('Kunde');
  });
});
